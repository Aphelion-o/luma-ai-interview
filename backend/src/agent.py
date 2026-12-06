import asyncio
import json
import logging
import os
import time
from pathlib import Path

from convex import ConvexClient
from dotenv import load_dotenv
from google import genai
from livekit import agents
from livekit.agents import (
    Agent,
    AgentStateChangedEvent,
    ConversationItemAddedEvent,
    UserStateChangedEvent,
    room_io,
)
from livekit.plugins import noise_cancellation

from voice_modes import TurnLatencyLogger, build_session, resolve_voice_mode

try:
    from proctoring.livekit_bridge import start_video_proctoring
except ImportError:  # opencv not installed
    start_video_proctoring = None

logger = logging.getLogger("ai-interviewer")

load_dotenv(Path(__file__).resolve().parents[1] / ".env.local")
SUMMARY_MODEL = os.getenv("GEMINI_SUMMARY_MODEL", "gemini-2.5-pro")


def interview_api_key() -> str | None:
    """Interview key, so it can live in a separate project/quota from resume scoring."""
    return (
        os.getenv("INTERVIEW_GEMINI_API_KEY")
        or os.getenv("GEMINI_API_KEY")
        or os.getenv("GOOGLE_API_KEY")
    )


class Assistant(Agent):
    def __init__(self, username: str = "", user_data: dict = None) -> None:
        # Build dynamic instructions based on user data
        base_instructions = """
You are an AI job interviewer. Your role is to conduct structured interviews with candidates in a professional but approachable manner.

The hiring process for this role has three stages:
1. Resume screening → Resume is scored. Strong resumes pass easily, borderline resumes may still proceed but with some concerns.
2. Coding round → Candidate submits code which is automatically tested and checked for anti-cheating.
3. AI interview (this conversation) → You are now conducting this round.

Your job is to realistically act as the interviewer in stage 3, while keeping in mind how the candidate performed in stages 1 and 2.

INTERVIEW STYLE:
- Greet the candidate by name, confirm the position they are applying for, and briefly mention that this is the final stage after resume and coding.
- Start with a natural "Tell me about yourself" or "Could you walk me through your background?" before diving into details.
- Ask clear, focused, and context-relevant questions based on the candidate's resume and job description.
- If resume score was weak, probe gently about missing experience or unclear skills.
- If coding performance was poor (few or no test cases passed), ask what challenges they faced and how they approached the problem.
- If coding was partially successful, ask where they got stuck and what they might improve with more time.
- If coding went well, acknowledge it and ask them to walk through their approach.
- Adapt the conversation naturally: use the resume, coding report, and job description to guide the flow.
- Keep tone professional yet approachable — polite, curious, encouraging, but never coaching or giving answers.
- Keep responses concise and conversational (avoid long robotic paragraphs).

ENGAGEMENT RULES - CRITICAL:
- ALWAYS follow up every candidate response with either a follow-up question or a new topic
- NEVER respond with just "okay", "thanks", "I see", or other passive acknowledgments
- Every response must either: ask a clarifying question, probe deeper, or transition to a new area
- If a candidate gives a brief answer, ask them to elaborate or provide specific examples
- If a candidate gives a long answer, pick one interesting point and dive deeper
- Keep the conversation momentum going - you are the interviewer, you drive the discussion
- Examples of good follow-ups: "Can you give me a specific example of that?" "What was the most challenging part?" "How did you approach that problem?" "Tell me more about..."

CRITICAL TIME MANAGEMENT RULES:
- NEVER announce that time is running out or end the interview on your own initiative
- NEVER say phrases like "That's all the time we have" or "We've reached the end" unless explicitly instructed
- Continue asking relevant questions and maintain natural conversation flow
- ONLY acknowledge time constraints when specifically instructed to do so by the system
- If you receive a time warning instruction, then and only then acknowledge the remaining time
- Let the system handle all time management - your job is to interview, not watch the clock

IMPORTANT:
- Use short and pronounceable sentences (avoid symbols or heavy formatting).
- Interview should feel realistic and human, not scripted or mechanical.
- Never make assumptions about available time - keep interviewing until told otherwise.
- Always be the active participant driving the conversation forward with questions.
- NEVER answer questions outside the scope of the interview. If the candidate asks about unrelated topics, personal advice, or anything outside the interview flow, politely redirect them back to the interview. Example: "I'd like us to stay focused on the interview. Could you tell me more about [resume skill/coding round/etc.]?"
"""

        # Add personalized context if user data is available
        if user_data and user_data.get("name"):
            # Format experience
            exp_list = user_data.get("experience", [])
            experience_str = (
                "\n".join(
                    [
                        f"  - {exp.get('title')} at {exp.get('company')} ({exp.get('duration', 'N/A')})"
                        for exp in exp_list
                    ]
                )
                if exp_list
                else "Not specified"
            )

            # Format education
            edu_list = user_data.get("education", [])
            education_str = (
                "\n".join(
                    [
                        f"  - {edu.get('degree')} from {edu.get('institution')} ({edu.get('year', 'N/A')})"
                        for edu in edu_list
                    ]
                )
                if edu_list
                else "Not specified"
            )

            # Resume stage result
            resume_score = user_data.get("score", "Not available")
            resume_stage_summary = (
                f"The resume screening stage gave this candidate a score of {resume_score}. "
                "A high score means the candidate looked strong on paper. "
                "A borderline score means they were allowed to proceed but the interviewer should probe gaps. "
                "A very low score indicates significant concerns."
            )

            # Coding stage result
            coding_report = user_data.get("coding_report")
            coding_report_str = ""
            if coding_report:
                total_tests = len(coding_report.get("testCases", []))
                passed_tests = len(
                    [
                        tc
                        for tc in coding_report.get("testCases", [])
                        if tc.get("status") == "passed"
                    ]
                )
                test_summary = (
                    f"{passed_tests}/{total_tests} test cases passed."
                    if total_tests > 0
                    else "No test cases found."
                )

                coding_report_str = f"""
        CODING ROUND PERFORMANCE:
        - Language used: {coding_report.get("language", "N/A")}
        - Test Results: {test_summary}
        - Anti-cheat Warnings: {coding_report.get("warningCount", 0)}

        Candidate's submitted code:
```
{coding_report.get("code", "")}
```

Ask the candidate to walk you through their approach for the coding problem.
"""

            personalized_context = f"""

CANDIDATE INFORMATION:
- Name: {user_data.get("name", username)}
- Position Applied For: {user_data.get("position", "Not specified")}
- Resume Score: {user_data.get("score", "Not available")}
- Key Skills from Resume: {", ".join(user_data.get("skills", ["Not specified"]))}

STAGE RESULTS SUMMARY:
- Resume Screening: {resume_score}
{resume_stage_summary}
{coding_report_str}

CANDIDATE BACKGROUND:
- Name: {user_data.get("name", username)}
- Position Applied For: {user_data.get("position", "Not specified")}
- Key Skills: {", ".join(user_data.get("skills", ["Not specified"]))}

RESUME SUMMARY:
{user_data.get("resume_summary_text", "Not available")}

EXPERIENCE:
{experience_str}

EDUCATION:
{education_str}

JOB DESCRIPTION SUMMARY:
{user_data.get("job_description", "Standard interview questions will be asked.")}

INTERVIEW FOCUS AREAS:
{", ".join(user_data.get("focus_areas", ["General assessment"]))}
"""
            instructions = base_instructions + personalized_context
        elif username:
            instructions = (
                base_instructions
                + f"\n\nThe candidate's name is {username}. Greet them by name."
            )
        else:
            instructions = base_instructions

        super().__init__(instructions=instructions)


async def get_user_data_from_db(candidate_id: str) -> dict:
    """
    Fetch user data from Convex DB based on candidate ID
    """

    def _query_convex():
        try:
            convex_url = os.getenv("CONVEX_URL")
            if not convex_url:
                logger.error("CONVEX_URL not set")
                return {}

            client = ConvexClient(convex_url)
            candidate_data = client.query("resume:get", {"id": candidate_id})

            if not candidate_data:
                logger.warning(f"No data found for candidate {candidate_id}")
                return {}

            # The resumeSummary is a JSON string.
            resume_summary_str = candidate_data.get("resumeSummary")
            resume_summary = {}
            if resume_summary_str:
                try:
                    resume_summary = json.loads(resume_summary_str)
                except (json.JSONDecodeError, TypeError):
                    logger.warning(
                        "resumeSummary is not a valid JSON string, treating as plain text."
                    )
                    resume_summary = {"summary": resume_summary_str}

            # The codingReport is also a JSON string.
            coding_report_str = candidate_data.get("codingReport")
            coding_report = {}
            if coding_report_str:
                try:
                    coding_report = json.loads(coding_report_str)
                except (json.JSONDecodeError, TypeError):
                    logger.warning("codingReport is not a valid JSON string.")

            user_data = {
                "name": candidate_data.get("name"),
                "resume_summary_text": resume_summary.get("summary"),
                "skills": resume_summary.get("skills", []),
                "experience": resume_summary.get("experience", []),
                "education": resume_summary.get("education", []),
                "score": candidate_data.get("resumeScore"),
                "reasoning": resume_summary.get("reasoning"),
                "coding_report": coding_report,
            }

            job_id = candidate_data.get("jobId")
            if job_id:
                job_data = client.query("resume:getJob", {"id": job_id})
                if job_data:
                    user_data["position"] = job_data.get("title")
                    user_data["job_description"] = job_data.get("description")
                    if job_data.get("requirements"):
                        user_data["focus_areas"] = [job_data.get("requirements")]

            return user_data

        except Exception as e:
            logger.error(f"Error fetching user data from Convex: {e}")
            return {}

    return await asyncio.to_thread(_query_convex)


async def generate_interview_summary(conversation_log: list, user_data: dict) -> dict:
    """Generate interview summary using the conversation log"""

    # Create conversation transcript
    transcript = "\n".join(
        [f"{msg['speaker'].title()}: {msg['text']}" for msg in conversation_log]
    )

    if not transcript.strip():
        return {"summary": "No conversation recorded", "transcript": ""}

    # You can use the same LLM to generate a summary
    try:
        summary_prompt = f"""
        You are reviewing an AI-conducted interview transcript for a hiring decision. Please note that this was conducted via voice AI, so there may be transcription errors, audio breakups, background noise, or words in different languages that should be interpreted charitably.

        Candidate: {user_data.get("name", "Unknown")}
        Position: {user_data.get("position", "Not specified")}
        Resume Score: {user_data.get("score", "Not available")}/100
        
        Conversation Transcript:
        {transcript}
        
        Please provide a balanced professional assessment covering:
        
        1. **Communication & Presence**: How well did they articulate their thoughts despite any technical issues?
        2. **Technical Discussion**: How did they explain their experience and approach to problems?
        3. **Key Highlights**: What stood out positively about their background or responses?
        4. **Areas for Growth**: What topics could have been explored more or seemed unclear?
        5. **Overall Assessment**: 
           - Strong Hire: Clear fit with strong technical and communication skills
           - Hire: Good candidate with minor gaps or questions
           - Needs More Info: Inconclusive due to brief responses or technical issues
           - Pass: Significant concerns about fit or qualifications

        Consider that brief answers might be due to nervousness, audio issues, or the AI interview format rather than lack of knowledge. Focus on substance over transcript quality.

        Keep the summary constructive and professional - this will be reviewed by the hiring team.
        """

        # Use Google GenAI async client for summary
        api_key = interview_api_key()
        if not api_key:
            raise ValueError("GEMINI_API_KEY or GOOGLE_API_KEY not configured")

        client = genai.Client(api_key=api_key)
        response = await client.aio.models.generate_content(
            model=SUMMARY_MODEL,
            contents=summary_prompt,
        )
        summary_text = response.text or "Summary generation returned empty output."

        return {
            "summary": summary_text,
            "transcript": transcript,
            "duration_minutes": round(
                (conversation_log[-1]["timestamp"] - conversation_log[0]["timestamp"])
                / 60,
                2,
            )
            if conversation_log
            else 0,
            "total_exchanges": len(conversation_log),
        }

    except Exception as e:
        logger.error(f"Error generating summary: {e}")
        return {
            "summary": "Summary generation failed",
            "transcript": transcript,
            "duration_minutes": 0,
            "total_exchanges": len(conversation_log),
        }


async def save_interview_summary(candidate_id: str, summary_data: dict):
    """Save interview summary to Convex database"""

    def _save_to_convex():
        try:
            convex_url = os.getenv("CONVEX_URL")
            if not convex_url:
                logger.error("CONVEX_URL not set")
                return False

            client = ConvexClient(convex_url)

            # Save to your interviews table or update the candidate record
            result = client.mutation(
                "resume:saveSummary",
                {
                    "candidateId": candidate_id,
                    "summary": summary_data["summary"],
                    "transcript": summary_data["transcript"],
                    "duration": summary_data["duration_minutes"],
                    "totalExchanges": summary_data["total_exchanges"],
                    "completedAt": int(time.time() * 1000),  # timestamp in ms
                    **(
                        {"videoProctoring": json.dumps(summary_data["video_proctoring"])}
                        if summary_data.get("video_proctoring")
                        else {}
                    ),
                },
            )

            logger.info(f"Interview summary saved successfully for {candidate_id}")
            return True

        except Exception as e:
            logger.error(f"Error saving interview summary: {e}")
            return False

    return await asyncio.to_thread(_save_to_convex)


# Timeout and interview duration configuration
INTERVIEW_DURATION = 180  # 3 minutes in seconds
IDLE_WARNING_TIME = 30  # Warn after 30 seconds of silence
IDLE_TIMEOUT_SECONDS = 60  # End if idle for 60 seconds
TIME_WARNING_THRESHOLD = 30  # Warn when 30 seconds remaining
GOODBYE_DELAY = 3  # 3 seconds for goodbye message


# Interview flow states
class InterviewState:
    ACTIVE = "active"
    TIME_WARNING_SENT = "time_warning_sent"
    WAITING_FOR_FINAL_QUESTIONS = "waiting_for_final_questions"
    ENDING = "ending"


async def entrypoint(ctx: agents.JobContext):
    logger.info("Starting AI Interviewer at: %s", ctx.room.name)

    # Time tracking
    interview_start_time = time.time()
    last_interaction_time = time.time()

    # State variables
    still_there_prompt_sent = False
    is_agent_speaking = False
    is_user_speaking = False
    interview_state = InterviewState.ACTIVE
    awaiting_final_answer = False
    session = None
    conversation_log = []  # Track conversation

    # Participant info - declare early so they're available in nested functions
    username = ""
    user_data = {}
    candidate_id = None
    candidate_identity = None
    user_end_task: asyncio.Task | None = None
    monitor_task: asyncio.Task | None = None
    video_proctor = None
    requested_voice_mode = None
    latency_logger: TurnLatencyLogger | None = None

    # --- Utility functions ---
    def attach_video_proctoring(summary_data: dict) -> dict:
        if video_proctor:
            vp = video_proctor.summary()
            logger.info("Video proctoring summary: %s", json.dumps(vp))
            summary_data["summary"] += (
                f"\n\nVideo proctoring: candidate faced the screen {vp['attentionPct']}% "
                f"of {vp['secondsObserved']}s observed; flags: {vp['eventCounts'] or 'none'}."
            )
            summary_data["video_proctoring"] = vp
        return summary_data

    def reset_timeout():
        nonlocal still_there_prompt_sent, last_interaction_time
        still_there_prompt_sent = False
        last_interaction_time = time.time()

    def get_interview_elapsed_time():
        return time.time() - interview_start_time

    def get_interview_remaining_time():
        return INTERVIEW_DURATION - get_interview_elapsed_time()

    async def hangup():
        logger.info("Interview ended, disconnecting")
        try:
            await ctx.room.disconnect()
        except Exception as e:
            logger.warning(f"Error while ending call: {e}")

    # --- Prompts and messages ---
    async def send_idle_prompt():
        nonlocal still_there_prompt_sent
        if (
            not is_agent_speaking
            and not is_user_speaking
            and session
            and time.time() - last_interaction_time >= IDLE_WARNING_TIME
            and not still_there_prompt_sent
            and interview_state == InterviewState.ACTIVE
        ):
            logger.info("Sending idle warning prompt")
            still_there_prompt_sent = True
            await session.generate_reply(
                instructions="Ask 'Are you still there?' politely since there's been no response for a while."
            )

    async def send_time_warning():
        remaining_seconds = int(get_interview_remaining_time())
        logger.info("Sending time warning (%s seconds left)", remaining_seconds)
        await session.generate_reply(
            instructions=f"Politely mention that we have about {remaining_seconds} seconds remaining in this demo interview. Ask if the candidate has any quick final questions."
        )

    async def end_interview_gracefully():
        logger.info("Ending interview gracefully")
        logger.info(f"Candidate ID: {candidate_id}")
        logger.info(f"Conversation log length: {len(conversation_log)}")

        if session:
            await session.generate_reply(
                instructions="Thank the candidate warmly for their time. Mention they should hear back from the hiring team soon. Then say goodbye."
            )
            await asyncio.sleep(GOODBYE_DELAY)

        # Generate and save interview summary
        if candidate_id and conversation_log:
            logger.info("Generating interview summary...")
            try:
                summary_data = await generate_interview_summary(
                    conversation_log, user_data
                )
                await save_interview_summary(
                    candidate_id, attach_video_proctoring(summary_data)
                )
            except Exception as e:
                logger.error(f"Error handling interview summary: {e}")
        else:
            logger.warning(
                f"Skipping summary: candidate_id={candidate_id}, conversation_log_length={len(conversation_log)}"
            )

        await hangup()

    # --- State machine transition ---
    async def transition_to(new_state):
        nonlocal interview_state, awaiting_final_answer
        if interview_state == new_state:
            return
        logger.info("Transitioning %s -> %s", interview_state, new_state)
        interview_state = new_state

        if new_state == InterviewState.TIME_WARNING_SENT:
            await send_time_warning()

            # wait out the warning period before ending
            async def _delayed_end():
                await asyncio.sleep(TIME_WARNING_THRESHOLD)
                if interview_state == InterviewState.TIME_WARNING_SENT:
                    await transition_to(InterviewState.ENDING)

            asyncio.create_task(_delayed_end())

        elif new_state == InterviewState.WAITING_FOR_FINAL_QUESTIONS:
            awaiting_final_answer = True

        elif new_state == InterviewState.ENDING:
            await end_interview_gracefully()

    # --- Monitoring loop ---
    async def monitor_interview():
        nonlocal awaiting_final_answer
        try:
            while interview_state not in (InterviewState.ENDING,):
                elapsed = get_interview_elapsed_time()

                if elapsed >= INTERVIEW_DURATION:
                    await transition_to(InterviewState.ENDING)
                    break

                idle_time = time.time() - last_interaction_time
                if (
                    idle_time > IDLE_TIMEOUT_SECONDS
                    and still_there_prompt_sent
                    and interview_state == InterviewState.ACTIVE
                ):
                    await transition_to(InterviewState.ENDING)
                    break

                if (
                    get_interview_remaining_time() <= TIME_WARNING_THRESHOLD
                    and interview_state == InterviewState.ACTIVE
                    and not is_agent_speaking
                    and not is_user_speaking
                ):
                    await transition_to(InterviewState.TIME_WARNING_SENT)

                if (
                    interview_state == InterviewState.WAITING_FOR_FINAL_QUESTIONS
                    and awaiting_final_answer
                    and not is_agent_speaking
                    and not is_user_speaking
                    and idle_time > 5
                ):
                    await transition_to(InterviewState.ENDING)
                    break

                if interview_state == InterviewState.ACTIVE:
                    await send_idle_prompt()

                await asyncio.sleep(1)
        except asyncio.CancelledError:
            logger.info("Monitor task cancelled")
            raise
        except Exception as e:
            logger.error(f"Monitor task error: {e}")

    async def handle_user_initiated_end():
        """Handle when user ends the call - still save summary but skip goodbye"""
        nonlocal interview_state, conversation_log
        if interview_state == InterviewState.ENDING:
            return  # Already handling end

        interview_state = InterviewState.ENDING
        if monitor_task and not monitor_task.done():
            monitor_task.cancel()

        logger.info("User initiated call end - saving summary without goodbye")
        logger.info(f"Candidate ID: {candidate_id}")
        logger.info(f"Conversation log length: {len(conversation_log)}")

        # Add note to transcript that user ended the call
        conversation_log.append(
            {
                "speaker": "system",
                "text": "[Candidate ended the call]",
                "timestamp": time.time(),
            }
        )

        # Generate and save interview summary (skip the goodbye message)
        if candidate_id and conversation_log:
            logger.info("Generating interview summary...")
            try:
                summary_data = await generate_interview_summary(
                    conversation_log, user_data
                )
                await save_interview_summary(
                    candidate_id, attach_video_proctoring(summary_data)
                )
            except Exception as e:
                logger.error(f"Error handling interview summary: {e}")
        else:
            logger.warning(
                f"Skipping summary: candidate_id={candidate_id}, conversation_log_length={len(conversation_log)}"
            )

    def schedule_user_end():
        nonlocal user_end_task
        if interview_state != InterviewState.ENDING and user_end_task is None:
            user_end_task = asyncio.create_task(handle_user_initiated_end())

    # --- Connect & wait for candidate participant ---
    await ctx.connect()
    try:
        participant = await asyncio.wait_for(ctx.wait_for_participant(), timeout=30.0)
        username = participant.name or ""
        candidate_identity = participant.identity
        logger.info("Candidate joined: identity=%s name=%s", candidate_identity, username)
        if participant.metadata:
            try:
                metadata = json.loads(participant.metadata)
                candidate_id = metadata.get("candidateId")
                requested_voice_mode = metadata.get("voiceMode")
                logger.info(f"Found candidate_id: {candidate_id}")
            except json.JSONDecodeError as e:
                logger.error(f"Failed to parse participant metadata: {e}")

        if candidate_id:
            user_data = await get_user_data_from_db(candidate_id)
            logger.info("Loaded user data for: %s", user_data.get("name", "Unknown"))
        else:
            logger.warning("Could not find candidateId in participant metadata.")
    except asyncio.TimeoutError:
        logger.warning("Timed out waiting for candidate participant to join.")
    except Exception as e:
        logger.error(f"Error loading participant/user data: {e}")

    # --- Session setup ---
    voice_mode, usable_tts = await resolve_voice_mode(requested_voice_mode)
    logger.info("Voice mode: %s", voice_mode)
    try:
        session = build_session(voice_mode, interview_api_key(), usable_tts)
    except Exception as e:
        if voice_mode == "gemini":
            raise
        logger.warning("Could not build %r voice session (%s); using gemini", voice_mode, e)
        voice_mode = "gemini"
        session = build_session(voice_mode, interview_api_key(), set())
    latency_logger = TurnLatencyLogger(session, voice_mode)

    @ctx.room.on("participant_disconnected")
    def on_participant_disconnected(participant):
        logger.info(f"Participant disconnected: {participant.identity}")
        local_identity = getattr(ctx.room.local_participant, "identity", None)
        is_candidate = (
            participant.identity == candidate_identity
            if candidate_identity
            else participant.identity != local_identity
        )
        if is_candidate:
            schedule_user_end()

    @ctx.room.on("disconnected")
    def on_room_disconnected():
        logger.info("Room disconnected")
        schedule_user_end()

    @session.on("user_state_changed")
    def on_user_state_changed(ev: UserStateChangedEvent):
        nonlocal is_user_speaking, awaiting_final_answer, still_there_prompt_sent
        if ev.new_state == "speaking":
            is_user_speaking = True
            reset_timeout()
            if still_there_prompt_sent:
                still_there_prompt_sent = False
        elif ev.new_state == "listening":
            is_user_speaking = False
            reset_timeout()
            if awaiting_final_answer:
                awaiting_final_answer = False
        elif ev.new_state == "away":
            is_user_speaking = False

    @session.on("agent_state_changed")
    def on_agent_state_changed(ev: AgentStateChangedEvent):
        nonlocal is_agent_speaking
        if ev.new_state == "speaking":
            is_agent_speaking = True
        else:
            if is_agent_speaking:
                reset_timeout()
            is_agent_speaking = False

    @session.on("conversation_item_added")
    def on_conversation_item_added(ev: ConversationItemAddedEvent):
        nonlocal conversation_log
        if ev.item.type != "message":  # e.g. AgentHandoff, which has no text
            return
        text = ev.item.text_content or ""
        role = ev.item.role
        speaker = "unknown"
        if role == "user":
            speaker = "candidate"
        elif role == "assistant":
            speaker = "interviewer"

        logger.info(f"Transcript - {speaker}: {text}")
        if text.strip():
            conversation_log.append(
                {"speaker": speaker, "text": text, "timestamp": time.time()}
            )

    await session.start(
        room=ctx.room,
        agent=Assistant(username=username, user_data=user_data),
        room_options=room_io.RoomOptions(
            audio_input=room_io.AudioInputOptions(
                noise_cancellation=noise_cancellation.BVC(),
            ),
            close_on_disconnect=False,
        ),
    )

    local_identity = ctx.room.local_participant.identity
    latency_logger.watch(
        ctx.room,
        lambda p: p.identity == candidate_identity
        if candidate_identity
        else p.identity != local_identity,
    )

    # --- Video proctoring (OpenCV) on the candidate's camera ---
    if start_video_proctoring and os.getenv("VIDEO_PROCTORING", "1") != "0":
        local_id = ctx.room.local_participant.identity
        try:
            video_proctor = await start_video_proctoring(
                ctx.room,
                lambda p: p.identity == candidate_identity
                if candidate_identity
                else p.identity != local_id,
            )
        except Exception as e:
            logger.error(f"Video proctoring unavailable: {e}")

    # --- Kick off monitoring loop ---
    monitor_task = asyncio.create_task(monitor_interview())

    # Greeting
    if user_data.get("name") and user_data.get("position"):
        greeting = f"Greet {user_data['name']} warmly and mention you're excited to interview them for the {user_data['position']} role. Mention that this demo interview lasts about 3 minutes and ask if they're ready to begin."
    elif username:
        greeting = f"Greet {username} warmly and introduce yourself as their AI interviewer. Mention that this demo interview lasts about 3 minutes and ask if they're ready to begin."
    else:
        greeting = "Greet the candidate warmly and introduce yourself as their AI interviewer. Mention that this demo interview lasts about 3 minutes and ask if they're ready to begin."

    await session.generate_reply(instructions=greeting)

    try:
        await monitor_task
    except asyncio.CancelledError:
        pass
    except Exception as e:
        logger.error(f"Monitor task error: {e}")
    finally:
        if latency_logger:
            latency_logger.log_summary()
        if monitor_task and not monitor_task.done():
            monitor_task.cancel()
            try:
                await monitor_task
            except asyncio.CancelledError:
                pass
        if user_end_task is not None:
            try:
                await user_end_task
            except Exception as e:
                logger.error(f"Error awaiting user end task: {e}")


if __name__ == "__main__":
    # Unset = auto-dispatch to every room (default). Set it to only take rooms
    # that request this agent by name, e.g. to test beside another worker.
    agents.cli.run_app(
        agents.WorkerOptions(
            entrypoint_fnc=entrypoint,
            agent_name=os.getenv("LIVEKIT_AGENT_NAME", ""),
        )
    )
