# Luma AI Interview — Backend

Python services for the Luma AI Interview platform:

1. **Resume Scoring API** (`resume_scoring/parse_score_api.py`): FastAPI service that downloads candidate resumes (PDF/DOCX) from Convex storage, extracts text (with optional Tesseract OCR fallback for scanned PDFs), evaluates against the job description via `google-genai` (Gemini), and writes scores/summaries back to Convex.
2. **AI Voice Interview Agent** (`src/agent.py`): LiveKit Agents worker using Gemini Live realtime voice + Convex candidate context (`resumeSummary`, `codingReport`, `jobs`) to conduct structured technical interviews and persist post-interview evaluations.

## Setup

```bash
uv sync
cp .env.example .env.local
```

Fill in `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_URL`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `CONVEX_DEPLOYMENT`, and `CONVEX_URL` in `.env.local`.

## Running

```bash
# Resume scoring API
uv run uvicorn resume_scoring.parse_score_api:app --reload --port 8000

# LiveKit voice agent
uv run python src/agent.py dev
```
