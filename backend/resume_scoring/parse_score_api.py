"""
Resume Scoring Pipeline with Convex DB Integration and FastAPI Endpoint

This module:
1. Connects to Convex DB using convex.ConvexClient
2. Retrieves resume PDF/DOCX files from Convex storage using resumeId
3. Parses PDFs (with OCR fallback for scanned PDFs) and DOCX documents
4. Uses Google GenAI (google-genai) to extract structured JSON summary and score resumes against job descriptions
5. Updates resumeScore and resumeSummary for a given candidate in the database
6. Exposes FastAPI endpoints (/health, /score-resume/{candidate_id})
"""

import json
import logging
import os
import re
import time
from dataclasses import dataclass
from datetime import datetime
from io import BytesIO
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import docx
import pdfplumber
import requests
import uvicorn
from convex import ConvexClient
from dotenv import load_dotenv
from fastapi import BackgroundTasks, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

try:
    import pytesseract
    from pdf2image import convert_from_bytes

    OCR_AVAILABLE = True
except ImportError:
    OCR_AVAILABLE = False
    convert_from_bytes = None
    pytesseract = None

# Load environment variables from backend/.env.local regardless of working directory
ENV_PATH = Path(__file__).resolve().parents[1] / ".env.local"
load_dotenv(ENV_PATH)
GEMINI_API_KEY = (
    os.getenv("RESUME_GEMINI_API_KEY")
    or os.getenv("GEMINI_API_KEY")
    or os.getenv("GOOGLE_API_KEY")
)
CONVEX_URL = os.getenv("CONVEX_URL")
GEMINI_SCORING_MODEL = os.getenv("GEMINI_SCORING_MODEL", "gemini-2.5-flash-lite")
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
    if origin.strip()
]

if not GEMINI_API_KEY:
    raise ValueError(f"GEMINI_API_KEY (or GOOGLE_API_KEY) not found in {ENV_PATH}")
if not CONVEX_URL:
    raise ValueError(f"CONVEX_URL not found in {ENV_PATH}")

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(levelname)s - %(message)s",
    handlers=[logging.FileHandler("resume_scoring.log"), logging.StreamHandler()],
)
logger = logging.getLogger(__name__)

# --- FastAPI App Definition ---
app = FastAPI(
    title="Resume Scoring API",
    description="An API to trigger resume analysis and scoring for candidates.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],  # allow POST, GET, etc.
    allow_headers=["*"],  # allow all headers (Authorization, etc.)
)


# --- Dataclasses ---
@dataclass
class CandidateData:
    """Structured candidate data"""

    id: str
    name: str
    email: str
    resume_id: str
    job_id: str


@dataclass
class JobData:
    """Structured job description data"""

    id: str
    title: str
    description: str
    requirements: str


class ExperienceItem(BaseModel):
    title: str = ""
    company: str = ""
    duration: str = ""
    description: str = ""


class EducationItem(BaseModel):
    degree: str = ""
    institution: str = ""
    year: str = ""


class ResumeSummarySchema(BaseModel):
    summary: str = ""
    skills: List[str] = Field(default_factory=list)
    experience: List[ExperienceItem] = Field(default_factory=list)
    education: List[EducationItem] = Field(default_factory=list)


class ResumeEvaluationSchema(BaseModel):
    summary: ResumeSummarySchema
    score: float = Field(ge=0, le=100)
    reasoning: str


# --- Core Processing Logic ---
class ResumeProcessorPipeline:
    """Enhanced pipeline for processing and scoring resumes from Convex storage"""

    def __init__(self, convex_url: str):
        """Initialize the pipeline with Convex client and Google GenAI client"""
        try:
            self.client = ConvexClient(convex_url)
            logger.info("Successfully connected to Convex")
        except Exception as e:
            logger.error(f"Failed to initialize ConvexClient: {e}")
            raise

        try:
            self.genai_client = genai.Client(api_key=GEMINI_API_KEY)
            self.generation_config = types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ResumeEvaluationSchema,
                temperature=0.1,
                max_output_tokens=2048,
            )
            logger.info("Successfully initialized Google GenAI client (%s)", GEMINI_SCORING_MODEL)
        except Exception as e:
            logger.error(f"Failed to initialize Google GenAI client: {e}")
            raise

    def fetch_candidate_data(
        self, candidate_id: str
    ) -> Tuple[Optional[CandidateData], Optional[JobData]]:
        """Fetch candidate and associated job data from Convex"""
        try:
            candidate_result = self.client.query("resume:get", {"id": candidate_id})
            if not candidate_result:
                logger.warning(f"Candidate {candidate_id} not found")
                return None, None

            candidate = (
                candidate_result[0]
                if isinstance(candidate_result, list)
                else candidate_result
            )

            required_fields = ["_id", "name", "resumeId"]
            if not all(field in candidate for field in required_fields):
                logger.error(f"Missing required fields in candidate data: {candidate}")
                return None, None

            candidate_data = CandidateData(
                id=candidate["_id"],
                name=candidate.get("name", "Unknown"),
                email=candidate.get("email", ""),
                resume_id=candidate["resumeId"],
                job_id=candidate.get("jobId", ""),
            )

            job_data = None
            if candidate_data.job_id:
                try:
                    job_result = self.client.query(
                        "resume:getJob", {"id": candidate_data.job_id}
                    )
                    if job_result:
                        job = (
                            job_result[0]
                            if isinstance(job_result, list)
                            else job_result
                        )
                        if job and isinstance(job, dict):
                            job_data = JobData(
                                id=job.get("_id", candidate_data.job_id),
                                title=job.get("title", "Software Developer"),
                                description=job.get(
                                    "description",
                                    "General software development position",
                                ),
                                requirements=job.get(
                                    "requirements", "Programming experience required"
                                ),
                            )
                except Exception as e:
                    logger.warning(
                        f"Failed to fetch job data for {candidate_data.job_id}: {e}"
                    )

            if not job_data:
                logger.info(f"Using default job data for candidate {candidate_id}")
                job_data = JobData(
                    id="default",
                    title="Software Developer",
                    description="General software development position requiring programming skills",
                    requirements="Experience with programming languages, problem-solving skills, and software development practices",
                )

            logger.info(
                f"Fetched data for {candidate_data.name} applying to {job_data.title}"
            )
            return candidate_data, job_data

        except Exception as e:
            logger.error(f"Error fetching candidate data for {candidate_id}: {e}")
            return None, None

    def get_resume_content(self, resume_id: str) -> Optional[bytes]:
        """Download resume PDF content from Convex storage"""
        try:
            resume_url = self.client.query(
                "resume:getResumeUrl", {"storageId": resume_id}
            )
            if not resume_url:
                logger.error(f"Failed to get resume URL for {resume_id}")
                return None

            response = requests.get(resume_url, timeout=30)
            response.raise_for_status()

            logger.info(
                f"Successfully downloaded resume {resume_id} ({len(response.content)} bytes)"
            )
            return response.content

        except requests.RequestException as e:
            logger.error(f"Failed to download resume {resume_id}: {e}")
            return None
        except Exception as e:
            logger.error(f"Unexpected error downloading resume {resume_id}: {e}")
            return None

    def extract_text_from_resume(self, resume_content: bytes) -> str:
        """Extract text from PDF (with OCR fallback) or DOCX bytes"""
        if resume_content.startswith(b"PK"):
            try:
                document = docx.Document(BytesIO(resume_content))
                parts = [p.text.strip() for p in document.paragraphs if p.text.strip()]
                for table in document.tables:
                    for row in table.rows:
                        row_text = " | ".join(
                            cell.text.strip() for cell in row.cells if cell.text.strip()
                        )
                        if row_text:
                            parts.append(row_text)
                text = "\n".join(parts)
                if text.strip():
                    return text.strip()
            except Exception as e:
                logger.warning(f"DOCX extraction failed, trying PDF fallback: {e}")

        text = ""
        try:
            with pdfplumber.open(BytesIO(resume_content)) as pdf:
                for page in pdf.pages:
                    page_text = page.extract_text()
                    if page_text and page_text.strip():
                        text += page_text + "\n"

            if text.strip():
                text = re.sub(r"\n\s*\n", "\n\n", text)
                text = re.sub(r"[ \t]+", " ", text)
                return text.strip()

            if OCR_AVAILABLE:
                logger.info("Attempting OCR extraction...")
                images = convert_from_bytes(resume_content, dpi=200)
                ocr_text = ""
                for image in images:
                    page_text = pytesseract.image_to_string(image, lang="eng")
                    if page_text.strip():
                        ocr_text += page_text + "\n"

                if ocr_text.strip():
                    logger.info("Successfully extracted text using OCR")
                    return ocr_text.strip()

            logger.warning("No text could be extracted from resume")
            return ""

        except Exception as e:
            logger.error(f"Resume text extraction failed: {e}")
            return ""

    def score_resume_with_gemini(
        self, resume_text: str, job_data: JobData
    ) -> Tuple[float, Dict[str, Any], str]:
        """Use Gemini to analyze and score resume against job requirements"""
        max_chars = 8000
        if len(resume_text) > max_chars:
            resume_text = resume_text[:max_chars] + "... [truncated]"

        system_prompt = f"""
        You are an expert ATS (Applicant Tracking System) that analyzes resumes and scores them against job requirements.

        JOB DETAILS:
        Title: {job_data.title}
        Description: {job_data.description}
        Requirements: {job_data.requirements}

        TASK:
        1. Extract structured information from the resume
        2. Score the resume (0-100) based on how well it matches the job requirements
        3. Consider: relevant skills, experience level, education, achievements, and overall fit

        SCORING CRITERIA:
        - Skills match (40%): How well do the candidate's skills align with job requirements?
        - Experience relevance (35%): Is the work experience relevant to the role?
        - Education fit (15%): Does education background support the role?
        - Overall presentation (10%): Is the resume well-structured and professional?

        OUTPUT FORMAT (strict JSON):
        {{
          "summary": {{
            "summary": "Brief 2-3 sentence overview of the candidate's profile",
            "skills": ["skill1", "skill2", "skill3", ...],
            "experience": [
              {{
                "title": "Job Title",
                "company": "Company Name", 
                "duration": "Date range",
                "description": "Brief description of role and achievements"
              }}
            ],
            "education": [
              {{
                "degree": "Degree Name",
                "institution": "School/University",
                "year": "Graduation year or date range"
              }}
            ]
          }},
          "score": 75,
          "reasoning": "Detailed explanation of the score including strengths and areas for improvement"
        }}

        You must only output a single, valid JSON object as specified above. Do not include any other text, explanation, or markdown formatting around the JSON.

        Analyze this resume:
        {resume_text}
        """

        try:
            max_retries = 3
            for attempt in range(max_retries):
                try:
                    response = self.genai_client.models.generate_content(
                        model=GEMINI_SCORING_MODEL,
                        contents=system_prompt,
                        config=self.generation_config,
                    )

                    if response.parsed is not None and isinstance(
                        response.parsed, ResumeEvaluationSchema
                    ):
                        parsed = response.parsed
                        summary = parsed.summary.model_dump()
                        score = max(0.0, min(100.0, float(parsed.score)))
                        reasoning = parsed.reasoning
                    else:
                        response_text = (response.text or "").strip()
                        if not response_text:
                            raise ValueError("Empty response from Gemini API")

                        if response_text.startswith("```json"):
                            response_text = response_text[7:]
                        if response_text.endswith("```"):
                            response_text = response_text[:-3]
                        response_text = response_text.strip()

                        result = json.loads(response_text)
                        if not all(
                            key in result for key in ["summary", "score", "reasoning"]
                        ):
                            raise ValueError("Missing required keys in response")

                        summary = result.get("summary", {})
                        score = max(0.0, min(100.0, float(result.get("score", 0))))
                        reasoning = result.get("reasoning", "No reasoning provided")

                        default_summary = {
                            "summary": "",
                            "skills": [],
                            "experience": [],
                            "education": [],
                        }
                        for key in default_summary:
                            if key not in summary:
                                summary[key] = default_summary[key]

                    logger.info(
                        f"Gemini scoring successful. Score: {score}, Reasoning: {reasoning[:100]}..."
                    )
                    return score, summary, reasoning

                except (json.JSONDecodeError, Exception) as e:
                    logger.warning(f"Gemini API error on attempt {attempt + 1}: {e}")
                    if attempt < max_retries - 1:
                        time.sleep(attempt + 1)
                        continue
                    else:
                        raise

        except Exception as e:
            logger.error(f"Gemini scoring failed after all retries: {e}")
            default_summary = {
                "summary": "Unable to process resume due to technical issues",
                "skills": [],
                "experience": [],
                "education": [],
            }
            return 0.0, default_summary, f"Processing failed: {str(e)}"

    def get_pending_candidates(self) -> List[str]:
        """Fetch IDs of candidates whose resumes have not been scored yet."""
        try:
            pending = self.client.query("resume:getPendingScoring", {})
            return [item["_id"] for item in (pending or []) if "_id" in item]
        except Exception as e:
            logger.error(f"Failed to fetch pending candidates: {e}")
            return []

    def update_candidate_scores(
        self,
        candidate_id: str,
        score: float,
        summary: Dict[str, Any],
        reasoning: str = "",
    ) -> bool:
        """Update candidate's resumeScore and resumeSummary in Convex"""
        try:
            payload_summary = {**summary, "reasoning": reasoning} if reasoning else summary
            self.client.mutation(
                "resume:updateScoreAndSummary",
                {
                    "id": candidate_id,
                    "score": score,
                    "summary": json.dumps(payload_summary),
                },
            )
            logger.info(
                f"Successfully updated candidate {candidate_id} with score {score}"
            )
            return True
        except Exception as e:
            logger.error(f"Failed to update candidate {candidate_id}: {e}")
            return False

    def process_resume(self, candidate_id: str) -> Optional[Dict[str, Any]]:
        """Process a single resume and return results"""
        logger.info(f"Processing candidate {candidate_id}")
        try:
            candidate_data, job_data = self.fetch_candidate_data(candidate_id)
            if not candidate_data or not job_data:
                logger.error(f"Failed to fetch data for candidate {candidate_id}")
                return None

            resume_content = self.get_resume_content(candidate_data.resume_id)
            if not resume_content:
                score, summary, reasoning = (
                    0.0,
                    {
                        "summary": "Failed to download resume content.",
                        "skills": [],
                        "experience": [],
                        "education": [],
                    },
                    "Failed to download resume.",
                )
            else:
                resume_text = self.extract_text_from_resume(resume_content)
                if not resume_text or len(resume_text.strip()) < 50:
                    logger.warning(
                        f"Insufficient text extracted for candidate {candidate_id}"
                    )
                    score, summary, reasoning = (
                        0.0,
                        {
                            "summary": "Resume could not be processed - insufficient text content.",
                            "skills": [],
                            "experience": [],
                            "education": [],
                        },
                        "Unable to extract sufficient text from resume.",
                    )
                else:
                    score, summary, reasoning = self.score_resume_with_gemini(
                        resume_text, job_data
                    )

            update_success = self.update_candidate_scores(
                candidate_id, score, summary, reasoning
            )

            result = {
                "candidate_id": candidate_id,
                "candidate_name": candidate_data.name,
                "job_title": job_data.title,
                "final_score": score,
                "reasoning": reasoning,
                "processed_at": datetime.now().isoformat(),
                "update_success": update_success,
            }

            logger.info(
                f"Completed processing for {candidate_data.name}: {score:.1f}/100"
            )
            return result

        except Exception as e:
            logger.error(
                f"Resume processing failed for candidate {candidate_id}: {e}",
                exc_info=True,
            )
            return None


# --- Background Task ---
def score_candidate_background(candidate_id: str):
    """Helper function to run the pipeline in the background."""
    logger.info(f"Initiating background scoring for candidate {candidate_id}")
    try:
        pipeline = ResumeProcessorPipeline(convex_url=CONVEX_URL)
        pipeline.process_resume(candidate_id)
    except Exception as e:
        logger.error(
            f"Background scoring for {candidate_id} failed to initialize or run: {e}",
            exc_info=True,
        )


# --- API Endpoints ---
@app.get("/health")
async def health_check():
    return {"status": "ok"}


@app.post("/score-resume/{candidate_id}", status_code=202)
async def score_candidate_endpoint(
    candidate_id: str, background_tasks: BackgroundTasks
):
    """
    Triggers the resume scoring process for a specific candidate.

    This endpoint accepts a candidate ID and schedules the scoring process to run
    in the background. It immediately returns a confirmation response.
    """
    logger.info(f"Received request to score resume for candidate: {candidate_id}")
    background_tasks.add_task(score_candidate_background, candidate_id)
    return {
        "message": "Resume scoring process initiated in the background.",
        "candidate_id": candidate_id,
    }


# --- Batch Processing (for manual runs) ---
def main():
    """Main function to process all pending candidates"""
    print("🚀 Starting Resume Scoring Pipeline...")
    try:
        pipeline = ResumeProcessorPipeline(CONVEX_URL)
        print("✅ Connected to Convex and Gemini")

        pending_ids = pipeline.get_pending_candidates()
        if not pending_ids:
            print("ℹ️  No candidates pending scoring.")
            return

        print(f"📋 Processing {len(pending_ids)} candidates...\n")
        successful, failed = 0, 0

        for i, candidate_id in enumerate(pending_ids, 1):
            print(f"[{i}/{len(pending_ids)}] Processing candidate {candidate_id}...")
            try:
                result = pipeline.process_resume(candidate_id)
                if result and result.get("update_success"):
                    print(
                        f"✅ {result['candidate_name']}: {result['final_score']:.1f}/100"
                    )
                    successful += 1
                else:
                    print(f"❌ {candidate_id}: Failed to process")
                    failed += 1
            except Exception as e:
                print(f"❌ {candidate_id}: Error - {str(e)}")
                failed += 1
            time.sleep(0.5)

        print("\n📊 Processing Complete:")
        print(f"✅ Successfully processed: {successful}")
        print(f"❌ Failed to process: {failed}")
        print("📄 Detailed logs saved to: resume_scoring.log")

    except Exception as e:
        logger.error(f"Pipeline execution failed: {e}")
        print(f"❌ Pipeline failed: {e}")


if __name__ == "__main__":
    # To run the batch processor instead of the API server, you can use:
    # python -c 'from resume_scoring.parse_score_api import main; main()'
    print("🚀 Starting FastAPI server for Resume Scoring API...")
    print("✅ Access the interactive API docs at http://localhost:8000/docs")
    uvicorn.run(app, host="0.0.0.0", port=8000)