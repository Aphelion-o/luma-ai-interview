# 🚀 AI Interview Platform

<img width="600" height="356" alt="image" src="https://github.com/user-attachments/assets/6c883dd5-9c60-4f2b-8a43-64c3ef793572" />


An intelligent platform designed to streamline the hiring process by automating resume screening, proctored coding assessments, and AI-powered voice interviews.

---

## ✨ Overview

This project aims to revolutionize recruitment by leveraging AI to handle repetitive and time-consuming tasks. It provides a multi-stage process for evaluating candidates:

1.  **Resume Screening:** Candidates upload resumes, which are automatically parsed (with OCR fallback) and scored against specific job descriptions using the Gemini AI model.
2.  **Coding Assessment:** Qualified candidates take a proctored coding test within an integrated Monaco editor environment. Anti-cheat mechanisms monitor tab switching and use camera input (via MediaPipe) for face detection and gaze tracking. Code execution and test case validation are handled via an external API (Piston API in this setup).
3.  **AI Voice Interview:** Candidates participate in a real-time voice interview conducted by a LiveKit AI Agent. The agent dynamically adjusts questions based on resume score, coding performance, and job requirements. Conversations are transcribed, and AI generates a summary assessment.
4.  **Recruiter Dashboard:** Recruiters can manage job openings, view candidate progress, scores, coding reports, interview transcripts, and AI-generated summaries in a centralized dashboard.

---

## 🌟 Key Features

* **📄 AI Resume Scoring:** Parses PDF/Word resumes (including OCR for scanned documents), extracts key information (skills, experience, education), and scores relevance against job descriptions using Google Gemini.
* **💻 Proctored Coding Assessments:**
    * Integrated Monaco Editor for coding.
    * Execution of code against predefined test cases (using Piston API).
    * Anti-cheat features: Tab switch detection, camera-based proctoring (multiple faces, no face, looking away) via MediaPipe.
    * Configurable time limits and warning thresholds.
* **🎙️ AI Voice Interviews:**
    * Real-time, conversational interviews powered by LiveKit Agents and Google Gemini LLM.
    * Context-aware questioning based on resume, coding results, and job description.
    * Real-time transcription and conversation logging.
    * Automated interview summary generation using AI.
* **📊 Recruiter Dashboard:** View candidate applications, resume scores, coding results (test cases passed/failed, warnings), interview transcripts, and AI summaries. (Currently mocked data, needs integration).
* **☁️ Convex Backend:** Leverages Convex for database storage (candidates, jobs, results) and file storage (resumes).
* **🚀 Real-time Communication:** Built on LiveKit for robust real-time audio/video communication during interviews.
* **🎨 Modern Frontend:** Built with Next.js, React, Tailwind CSS, and Shadcn/ui components.

---

## 🛠️ Tech Stack

* **Frontend:**
    * Framework: Next.js (App Router)
    * Language: TypeScript
    * UI: React, Tailwind CSS, Shadcn/ui, Radix UI
    * Real-time: `livekit-client`, `@livekit/components-react`
    * State Management/Backend: Convex (`convex/react`)
    * Code Editor: `@monaco-editor/react`
    * Camera Proctoring: `@mediapipe/tasks-vision`
    * Styling: `tailwind-merge`, `clsx`
    * Forms: `@tanstack/react-form`, `zod`
* **Backend (Resume Scoring & API):**
    * Framework: FastAPI
    * Language: Python
    * AI Model: Google Gemini (`google-generativeai`)
    * PDF Parsing: `pdfplumber`
    * OCR: `pytesseract`, `pdf2image` (requires Tesseract OCR installation)
    * Database Client: `convex`
    * API Server: `uvicorn`
* **Backend (AI Interview Agent):**
    * Framework: `livekit-agents` (Python SDK)
    * Language: Python
    * AI Model: Google Gemini (`google-generativeai`) via `livekit-plugins.google`
    * Real-time: `livekit` Python SDK
    * Database Client: `convex`
* **Database & Storage:** Convex

---

## ⚙️ Getting Started

Follow these steps to set up and run the project locally.

### Prerequisites

* **Node.js & pnpm:** Ensure you have Node.js (v18+) and pnpm installed. (Frontend uses pnpm).
* **Python:** Ensure you have Python (>=3.13 as specified in `pyproject.toml`) installed.
* **Tesseract OCR:** Install Tesseract OCR on your system. This is required for the backend's OCR functionality.
    * **macOS:** `brew install tesseract`
    * **Ubuntu/Debian:** `sudo apt update && sudo apt install tesseract-ocr`
    * **Windows:** Download from the [official Tesseract repository](https://github.com/UB-Mannheim/tesseract/wiki) and ensure the executable is in your system's PATH.
* **API Keys & URLs:**
    * **Convex:** Account required. You'll set up a deployment via the CLI.
    * **Google Gemini:** API Key required for resume scoring and interview summarization/agent LLM.
    * **LiveKit:** API Key, Secret, and URL for the LiveKit server (Cloud or self-hosted).

### Setup Steps

1.  **Clone the Repository:**
    ```bash
    git clone https://github.com/Aphelion-o/luma-ai-interview.git
    cd luma-ai-interview
    ```

2.  **Backend Setup:**
    * Navigate to the backend directory: `cd backend`
    * Create and activate a Python virtual environment:
        ```bash
        # Create
        python -m venv .venv
        # Activate (macOS/Linux)
        source .venv/bin/activate
        # Activate (Windows - Command Prompt)
        # .venv\Scripts\activate.bat
        # Activate (Windows - PowerShell)
        # .venv\Scripts\Activate.ps1
        ```
    * Install Python dependencies:
        ```bash
        pip install .
        # Or if you generate a requirements.txt: pip install -r requirements.txt
        ```
    * Set up environment variables:
        * Copy the example file: `cp .env.example .env.local`
        * Edit `.env.local` and fill in your actual keys/URLs:
            * `GEMINI_API_KEY`: Your Google Gemini API Key.
            * `CONVEX_URL`: Your Convex deployment URL (you'll get this after running `npx convex dev` in the frontend setup).
            * `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_URL`: Your LiveKit credentials.
            * `GOOGLE_API_KEY`: (If needed separately by any Google plugin, often same as Gemini key).

3.  **Frontend Setup:**
    * Navigate to the frontend directory: `cd ../frontend`
    * Install Node.js dependencies:
        ```bash
        pnpm install
        ```
    * Set up Convex:
        * Log in to Convex if you haven't already: `npx convex login`
        * Initialize Convex for the project (follow prompts): `npx convex dev`
        * This will deploy your schema and functions. **Copy the deployment URL** provided in the output. You'll need it for both frontend and backend environment variables.
        * Keep this process running in a separate terminal.
    * Set up environment variables:
        * Copy the example file: `cp .env.example .env.local`
        * Edit `.env.local` and fill in your actual keys/URLs:
            * `NEXT_PUBLIC_CONVEX_URL`: The Convex deployment URL you copied above.
            * `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_URL`: Your LiveKit credentials (needed for the API route generating tokens).

### Running the Application

You'll need multiple terminals open simultaneously.

1.  **Run Convex Backend:** (Should already be running from Frontend Setup step 3)
    * In the `frontend/` directory:
        ```bash
        npx convex dev
        ```
    * *Note:* You might use `--no-logs` if the output is too verbose.

2.  **Run Backend API Server (Resume Scoring):**
    * Open a new terminal.
    * Navigate to the backend directory: `cd backend`
    * Activate the virtual environment: `source .venv/bin/activate` (or equivalent for your OS)
    * Start the FastAPI server:
        ```bash
        uvicorn resume_scoring.parse_score_api:app --reload --port 8000
        ```

3.  **Run LiveKit AI Agent:**
    * Open another new terminal.
    * Navigate to the backend directory: `cd backend`
    * Activate the virtual environment: `source .venv/bin/activate` (or equivalent for your OS)
    * Start the LiveKit agent:
        ```bash
        python src/agent.py dev
        ```

4.  **Run Frontend Development Server:**
    * Open another new terminal.
    * Navigate to the frontend directory: `cd frontend`
    * Start the Next.js development server:
        ```bash
        pnpm dev
        ```

5.  **Access the Application:** Open your browser and navigate to `http://localhost:3000`.

---

## 🚀 Usage Flow

1.  **(Recruiter)** Access the recruiter section (e.g., `/recruiter/jobs/create`) to create a new job opening, specifying the title, description, and requirements.
2.  **(Candidate)** Navigates to the application landing page (`/`) and clicks "Get Started" which leads to the resume submission page (`/resume`).
3.  **(Candidate)** Fills in their details, selects the job they are applying for, uploads their resume (PDF/Word), and submits.
4.  **(System)** The backend API (`/score-resume/{candidate_id}`) is triggered. It fetches the resume, parses it, scores it using Gemini against the job description stored in Convex, and updates the candidate record in Convex.
5.  **(Candidate)** Sees the scoring result. If they pass (e.g., score >= 70), they are prompted to proceed to the coding round (`/start-test?candidateId=...`).
6.  **(Candidate)** On the `/start-test` page, system checks are performed (camera, mic, fullscreen), guidelines are displayed, and the candidate agrees to the terms.
7.  **(Candidate)** Clicks "Start Coding Assessment", enters fullscreen, and is redirected to the coding page (`/coding?candidateId=...`).
8.  **(Candidate)** Writes code in the Monaco editor, runs tests against predefined cases using the "Run Tests" button (which calls the Piston API). Anti-cheat mechanisms run in the background.
9.  **(Candidate)** Submits the assessment or the time runs out. The results (code, test status, warnings) are saved to Convex.
10. **(Candidate)** Is redirected to the test ended page (`/test-ended?status=...`). If the assessment was successful (not terminated due to violations), they are prompted to proceed to the interview (`/interview?candidateId=...`).
11. **(Candidate)** Clicks "Proceed to Interview", connects to a LiveKit room where the AI Agent joins automatically.
12. **(System & Candidate)** The AI Agent conducts the voice interview based on the candidate's profile (resume score, coding performance). The conversation is transcribed in real-time.
13. **(Candidate)** Completes the interview or hangs up.
14. **(System)** The AI Agent generates an interview summary and saves it along with the transcript to the candidate's record in Convex. The candidate is redirected to `/interview-complete`.
15. **(Recruiter)** Accesses the dashboard (`/recruiter/dashboard` or `/coding/result`) to view candidate lists, scores, coding reports, interview summaries, and transcripts.

## Demo data

This repo is a proof of concept. Every round can be retaken any number of times:
pressing Start always begins a fresh run with a full clock, and the latest result
replaces that round's result on the recruiter dashboard. Nothing locks a candidate out.

```bash
cd frontend
npx convex run seed:run              # wipe the DB and load mock jobs + candidates
npx convex run seed:testCandidate    # links for the live-demo "Test Candidate"
npx convex run seed:roundsCandidate '{"name":"Arjun Mehta"}'  # fresh candidate, no round results yet
```

`seed:run` deletes everything except the coding question bank (which it re-seeds),
so take a backup first if you need the data: `npx convex export --path backup.zip`.
