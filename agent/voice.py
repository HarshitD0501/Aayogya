"""System B — the LiveKit voice agent (design §6).

Pipeline: Deepgram STT  ->  Gemini (brain)  ->  Murf TTS, with Silero VAD and
optional multilingual turn detection. The Agent supports both spoken WebRTC/SIP
audio and in-room typed input (`lk.chat`), backed by BackendClient tools.

Run a worker:
    lk agent dev             # recommended hot-reload CLI
    python voice.py start    # production worker

The patient's backend token is read from the job metadata that your app sets when
it dispatches the agent (JSON: {"backend_token": "..."}). For standalone runs it
falls back to demo creds (set AAYOGYA_DEMO_IDENTIFIER / AAYOGYA_DEMO_PASSWORD).
"""
from __future__ import annotations

import asyncio
import functools
import json
import logging
import os
import re
import ssl
from collections.abc import AsyncIterable, AsyncIterator
from datetime import date, datetime

from livekit import rtc
from livekit.agents import (
    Agent,
    AgentServer,
    AgentSession,
    JobContext,
    JobExecutorType,
    JobProcess,
    ModelSettings,
    RunContext,
    cli,
    function_tool,
    tokenize,
)
from livekit.agents.tokenize import token_stream
from livekit.agents.voice import room_io
from livekit.agents.worker import ServerEnvOption
from livekit.plugins import deepgram, google, murf, silero

import config
import followup_prompt
import prompt
from backend_client import BackendClient, login_demo, safe
from profile_adapter import build_patient_instructions as _build_instructions, normalize_profile

logger = logging.getLogger("aayogya.agent")

# Windows cold-start: loading the certifi CA bundle into an SSL context is a
# one-shot ~0.2-5s blocking read the SDK does on the event loop at startup.
# Touch it here, BEFORE any loop exists, so the loop monitor never sees it.
ssl.create_default_context()

# Enhanced noise + background-voice cancellation (BVC): keeps a family member talking
# nearby or a noisy room from garbling the patient's speech. BVC runs on LiveKit Cloud;
# on a self-hosted SFU it's a no-op. Optional plugin — degrade gracefully if missing.
try:
    from livekit.plugins import noise_cancellation
except Exception:  # noqa: BLE001
    logger.info("noise-cancellation plugin not available; running without it")
    noise_cancellation = None


_PREFIXES_RE = re.compile(r"(Mr|St|Mrs|Ms|Dr)[.]")
_WEBSITES_RE = re.compile(r"[.](com|net|org|io|gov|edu|me)")
_DECIMAL_DOT_RE = re.compile(r"(?<=[0-9])\.(?=[0-9])")
_MULTI_DOT_RE = re.compile(r"\.{2,}")
_ALPHA_DOT_SPACE_RE = re.compile(r"\s([A-Za-z])[.] ")
_ACRONYM_STARTER_RE = re.compile(
    r"([A-Z][.][A-Z][.](?:[A-Z][.])?) (Mr|Mrs|Ms|Dr|Prof|Capt|Cpt|Lt|He\s|She\s|It\s|They\s|Their\s|Our\s|We\s|But\s|However\s|That\s|This\s|Wherever)"
)
_ACRONYM3_RE = re.compile(r"([A-Za-z])[.]([A-Za-z])[.]([A-Za-z])[.]")
_ACRONYM2_RE = re.compile(r"([A-Za-z])[.]([A-Za-z])[.]")
_SUFFIX_STARTER_RE = re.compile(
    r" (Inc|Ltd|Jr|Sr|Co)[.] (Mr|Mrs|Ms|Dr|Prof|Capt|Cpt|Lt|He\s|She\s|It\s|They\s|Their\s|Our\s|We\s|But\s|However\s|That\s|This\s|Wherever)"
)
_SUFFIX_RE = re.compile(r" (Inc|Ltd|Jr|Sr|Co)[.]")
_TRAIL_ALPHA_DOT_RE = re.compile(r" ([A-Za-z])[.]")
_SENT_END_QUOTE_RE = re.compile(r"([.!?。！？।॥])([\"”])")
_SENT_END_RE = re.compile(r"([.!?。！？।॥])(?![\"”])")


def _split_multilingual_sentences(
    text: str, *, min_sentence_len: int = 2, retain_format: bool = False
) -> list[tuple[str, int, int]]:
    """Split text at both English (., !, ?) and Devanagari (।, ॥) sentence boundaries.

    LiveKit's built-in Basic/BlingFire tokenizers ignore Devanagari danda (।), which
    otherwise forces Murf TTS to buffer an entire multi-sentence Hindi reply until
    LLM generation completes. Preserves exact punctuation for clean transcripts.
    """
    normalized = text.replace("\n", "<nel><stop>") if retain_format else text.replace("\n", " ")
    normalized = _PREFIXES_RE.sub(r"\1<prd>", normalized)
    normalized = _WEBSITES_RE.sub(r"<prd>\1", normalized)
    normalized = _DECIMAL_DOT_RE.sub("<prd>", normalized)
    normalized = _MULTI_DOT_RE.sub(lambda m: "<prd>" * len(m.group(0)), normalized)
    if "Ph.D" in normalized:
        normalized = normalized.replace("Ph.D.", "Ph<prd>D<prd>")
    normalized = _ALPHA_DOT_SPACE_RE.sub(r" \1<prd> ", normalized)
    normalized = _ACRONYM_STARTER_RE.sub(r"\1<stop> \2", normalized)
    normalized = _ACRONYM3_RE.sub(r"\1<prd>\2<prd>\3<prd>", normalized)
    normalized = _ACRONYM2_RE.sub(r"\1<prd>\2<prd>", normalized)
    normalized = _SUFFIX_STARTER_RE.sub(r" \1<stop> \2", normalized)
    normalized = _SUFFIX_RE.sub(r" \1<prd>", normalized)
    normalized = _TRAIL_ALPHA_DOT_RE.sub(r" \1<prd>", normalized)
    normalized = _SENT_END_QUOTE_RE.sub(r"\1\2<stop>", normalized)
    normalized = _SENT_END_RE.sub(r"\1<stop>", normalized)
    normalized = normalized.replace("<prd>", ".")
    if retain_format:
        normalized = normalized.replace("<nel>", "\n")

    parts = normalized.split("<stop>")
    plain_text = normalized.replace("<stop>", "")

    sentences: list[tuple[str, int, int]] = []
    buff = ""
    start_pos = 0
    end_pos = 0
    pre_pad = "" if retain_format else " "
    for match in parts:
        sentence = match if retain_format else match.strip()
        if not sentence:
            continue
        buff += pre_pad + sentence
        end_pos += len(match)
        if len(buff) > min_sentence_len:
            sentences.append((buff[len(pre_pad) :], start_pos, end_pos))
            start_pos = end_pos
            buff = ""

    if buff:
        sentences.append((buff[len(pre_pad) :], start_pos, len(plain_text)))
    return sentences


class MultilingualSentenceTokenizer(tokenize.SentenceTokenizer):
    """Streaming sentence tokenizer supporting both Hindi (।/॥) and English punctuation."""

    def __init__(
        self,
        *,
        min_sentence_len: int = 2,
        stream_context_len: int = 10,
        retain_format: bool = False,
    ) -> None:
        self._min_sentence_len = min_sentence_len
        self._stream_context_len = stream_context_len
        self._retain_format = retain_format

    def tokenize(self, text: str, *, language: str | None = None) -> list[str]:
        return [
            tok[0]
            for tok in _split_multilingual_sentences(
                text,
                min_sentence_len=self._min_sentence_len,
                retain_format=self._retain_format,
            )
        ]

    def stream(self, *, language: str | None = None) -> tokenize.SentenceStream:
        return token_stream.BufferedSentenceStream(
            tokenizer=functools.partial(
                _split_multilingual_sentences,
                min_sentence_len=self._min_sentence_len,
                retain_format=self._retain_format,
            ),
            min_token_len=self._min_sentence_len,
            min_ctx_len=self._stream_context_len,
        )


def build_patient_instructions(profile: dict | None = None) -> str:
    """Build Sahayak system instructions with truthful, non-hallucinated patient context."""
    return _build_instructions(prompt.SYSTEM_PROMPT, profile)


def _project_medicines(meds: object) -> str:
    if not meds:
        return "No active medicines found in patient records."
    if isinstance(meds, dict) and "error" in meds:
        return str(meds["error"])
    if not isinstance(meds, list):
        return "No active medicines found in patient records."
    projected = [
        {
            "brand": m.get("brand"),
            "salt": m.get("salt"),
            "strength": m.get("strength"),
            "form": m.get("form"),
            "dosage_notation": m.get("dosage_notation"),
            "timing": m.get("timing"),
            "status": m.get("status"),
            "prescriber": m.get("prescriber_name"),
        }
        for m in meds
        if isinstance(m, dict)
    ]
    return json.dumps(projected, ensure_ascii=False)


class _PatientToolsBase(Agent):
    """Shared per-patient backend tools and graceful call termination."""

    def __init__(self, *, instructions: str, client: BackendClient) -> None:
        super().__init__(instructions=instructions)
        self._client = client
        self._disconnect_task: asyncio.Task[None] | None = None

    @function_tool
    async def get_my_medicines(self, context: RunContext) -> str:
        """List the patient's current active medicines with how and when to take them."""
        meds = await safe(self._client.get_medicines(include_prices=False))
        return _project_medicines(meds)

    @function_tool
    async def check_drug_interactions(self, context: RunContext) -> str:
        """Check for dangerous interactions across ALL the patient's active medicines."""
        data = await safe(self._client.check_interactions())
        if not data:
            return "No drug interactions found."
        return json.dumps(data, ensure_ascii=False)

    @function_tool
    async def end_call(self, context: RunContext) -> str:
        """End the voice session cleanly after delivering a final polite goodbye."""
        logger.info("[AGENT] Ending call per session farewell.")

        async def _disconnect_after_playout() -> None:
            await asyncio.sleep(2.0)
            session = getattr(context, "session", None)
            if session is not None:
                try:
                    await session.aclose()
                except Exception as exc:  # noqa: BLE001
                    logger.debug("Session close on end_call: %s", exc)
            room = getattr(context, "room", None)
            if room is not None:
                try:
                    await room.disconnect()
                except Exception as exc:  # noqa: BLE001
                    logger.debug("Room disconnect on end_call: %s", exc)

        self._disconnect_task = asyncio.create_task(_disconnect_after_playout())
        return "Call ending cleanly after farewell."


_TTS_EMOJI_RE = re.compile(
    "["
    "\U0001F300-\U0001F6FF"
    "\U0001F900-\U0001FAFF"
    "\u2600-\u27BF"
    "\uFE0F"
    "]+",
    flags=re.UNICODE,
)


def sanitize_tts_text(text: str) -> str:
    """Strip emojis and collapse repeated punctuation so Murf speaks smoothly while transcripts stay verbatim."""
    cleaned = _TTS_EMOJI_RE.sub("", text)
    cleaned = re.sub(r"\?{2,}", "?", cleaned)
    cleaned = re.sub(r"!{2,}", "!", cleaned)
    cleaned = re.sub(r"[ \t]+([?!.])", r"\1", cleaned)
    return cleaned


class SahayakAssistant(_PatientToolsBase):
    """Browser & in-room voice+text health companion backed by per-patient tools."""

    def __init__(self, client: BackendClient, profile: dict | None = None) -> None:
        self.profile = normalize_profile(profile)
        super().__init__(instructions=build_patient_instructions(self.profile), client=client)

    def tts_node(self, text: AsyncIterable[str], model_settings: ModelSettings):
        """Filter non-speech symbols (emojis, '??') before Murf TTS without altering lk.transcription."""

        async def _filtered() -> AsyncIterator[str]:
            async for chunk in text:
                cleaned = sanitize_tts_text(chunk)
                if cleaned:
                    yield cleaned

        return Agent.default.tts_node(self, _filtered(), model_settings)

    @function_tool
    async def get_prescription_history(self, context: RunContext) -> str:
        """List the patient's past prescriptions and reports, newest first."""
        reports = await safe(self._client.list_reports(include_prices=False))
        if not reports:
            return "No past prescriptions or reports found."
        if isinstance(reports, dict) and "error" in reports:
            return str(reports["error"])
        projected = [
            {
                "id": r.get("id"),
                "prescription_date": r.get("prescription_date"),
                "follow_up_date": r.get("follow_up_date"),
                "prescriber_name": r.get("prescriber_name"),
                "prescriber_specialty": r.get("prescriber_specialty"),
                "medicines": [
                    m.get("brand")
                    for m in r.get("medicines", [])
                    if isinstance(m, dict) and m.get("brand")
                ],
            }
            for r in (reports[:5] if isinstance(reports, list) else [])
        ]
        return json.dumps(projected, ensure_ascii=False)


class DoctorFollowupAssistant(_PatientToolsBase):
    """Outbound telephony agent: 2-day doctor follow-up reminder and rescheduling."""

    def __init__(self, client: BackendClient, call_meta: dict) -> None:
        patient_name = call_meta.get("patient_name", "मरीज़")
        doctor_name = call_meta.get("doctor_name", "डॉक्टर")
        doctor_specialty = call_meta.get("doctor_specialty", "सामान्य चिकित्सा")
        follow_up_date = call_meta.get("follow_up_date", "")
        report_id = call_meta.get("report_id", 0)

        instructions = followup_prompt.FOLLOWUP_SYSTEM_PROMPT.format(
            patient_name=patient_name,
            doctor_name=doctor_name,
            doctor_specialty=doctor_specialty or "सामान्य चिकित्सा",
            follow_up_date=follow_up_date,
            lead_time=_lead_time_text(follow_up_date),
            report_id=report_id,
        )
        super().__init__(instructions=instructions, client=client)
        self._report_id = report_id

    @function_tool
    async def reschedule_appointment(
        self, context: RunContext, preferred_date_or_time: str, reason: str = ""
    ) -> str:
        """Call this tool immediately when the patient specifies when they will be free to reschedule their doctor checkup."""
        logger.info("[AGENT] Calling reschedule_appointment tool: %s (reason: %s)", preferred_date_or_time, reason)
        res = await safe(self._client.request_reschedule(self._report_id, preferred_date_or_time, reason))
        if isinstance(res, dict) and "error" in res:
            return "Unable to save reschedule preference at this moment."
        return (
            f"Preference recorded for {preferred_date_or_time}. "
            f"Please note that the appointment is not yet confirmed with the clinic."
        )


AayogyaAssistant = SahayakAssistant  # backward-compatibility alias

_HI_DAYS = ("आज", "कल", "परसों")


def _lead_time_text(follow_up_date: str) -> str:
    """Human lead-time in Hindi ('कल', '2 दिन बाद', '7 दिन बाद') from an ISO-ish date."""
    parsed = _parse_date(follow_up_date)
    if parsed is None:
        return follow_up_date or "जल्द"
    days = (parsed - _today()).days
    if days < 0:
        return follow_up_date
    if days < len(_HI_DAYS):
        return _HI_DAYS[days]
    return f"{days} दिन बाद, {follow_up_date} को"


def _parse_date(s: str):
    s = (s or "").strip()
    if not s:
        return None
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d-%b-%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def _today():
    return date.today()


def _parse_metadata(ctx: JobContext) -> dict:
    """Pull job or room metadata passed when dispatching the agent."""
    raw = getattr(ctx.job, "metadata", None)
    if not raw and getattr(ctx, "room", None):
        raw = getattr(ctx.room, "metadata", None)
    if not raw:
        return {}
    if isinstance(raw, dict):
        return raw
    try:
        return json.loads(raw)
    except (ValueError, TypeError):
        return {"backend_token": raw}


def _token_from_participant(participant) -> str | None:
    """Pull the backend token from the browser's join-token metadata."""
    raw = getattr(participant, "metadata", None)
    if not raw:
        return None
    try:
        return json.loads(raw).get("backend_token")
    except (ValueError, TypeError):
        return raw or None


def _make_llm() -> google.LLM:
    """Build the Gemini LLM using model defaults for minimum first-token latency.

    Explicitly omitting thinking_config avoids extra reasoning passes on
    gemini-3.5-flash-lite (~0.85s TTFT default vs ~1.28s with thinking_level="minimal").
    """
    return google.LLM(model=config.GEMINI_MODEL)


def _make_tts(*, is_outbound: bool = False) -> murf.TTS:
    """Configure Murf Falcon streaming TTS with Devanagari+English sentence splitting."""
    min_len = 1 if is_outbound else 2
    murf_kwargs: dict = {
        "voice": config.MURF_VOICE,
        "style": config.MURF_STYLE,
        "tokenizer": MultilingualSentenceTokenizer(min_sentence_len=min_len),
        "text_pacing": True,
        "min_buffer_size": 3,
        "max_buffer_delay_in_ms": 0,
    }
    if config.MURF_LOCALE:
        murf_kwargs["locale"] = config.MURF_LOCALE
    if config.MURF_MODEL:
        murf_kwargs["model"] = config.MURF_MODEL
    return murf.TTS(**murf_kwargs)


def _resolve_turn_detection():
    """Return optional ML TurnDetector when ENABLE_TURN_DETECTOR=1, else 'vad'."""
    if os.getenv("ENABLE_TURN_DETECTOR", "0") == "1":
        try:
            from livekit.agents.inference import TurnDetector

            return TurnDetector(version="v1-mini")
        except Exception as exc:  # noqa: BLE001
            logger.info("TurnDetector unavailable (%s); falling back to Silero VAD", exc)
    return "vad"


def _noise_cancellation_selector(params):
    """Select telephony vs browser BVC filter dynamically per participant kind."""
    if not noise_cancellation:
        return None
    participant = getattr(params, "participant", None)
    if (
        participant is not None
        and getattr(participant, "kind", None) == rtc.ParticipantKind.PARTICIPANT_KIND_SIP
        and hasattr(noise_cancellation, "BVCTelephony")
    ):
        return noise_cancellation.BVCTelephony()
    if hasattr(noise_cancellation, "BVC"):
        return noise_cancellation.BVC()
    return None


async def _handle_text_input(sess: AgentSession, ev: room_io.TextInputEvent) -> None:
    """Route typed `lk.chat` input into the active voice AgentSession."""
    text = (getattr(ev, "text", None) or "").strip()
    if not text:
        return
    await sess.interrupt()
    sess.generate_reply(user_input=text)


def build_room_options(*, is_outbound: bool = False) -> room_io.RoomOptions:
    """Build RoomOptions enabling voice+typed input (`lk.chat`) for browser rooms."""
    audio_input = room_io.AudioInputOptions(noise_cancellation=_noise_cancellation_selector)
    if is_outbound:
        return room_io.RoomOptions(audio_input=audio_input, text_input=False)
    return room_io.RoomOptions(
        audio_input=audio_input,
        text_input=room_io.TextInputOptions(text_input_cb=_handle_text_input),
        text_output=room_io.TextOutputOptions(sync_transcription=True),
    )


def prewarm(proc: JobProcess) -> None:
    """Synchronously load Silero VAD once per worker process before the job event loop starts."""
    proc.userdata["vad"] = silero.VAD.load(min_silence_duration=0.5)


async def _dial_patient(ctx: JobContext, call_meta: dict) -> str:
    """Outbound telephony: dial the patient's phone from inside the agent job."""
    from livekit import api

    phone = call_meta.get("patient_phone", "")
    trunk_id = call_meta.get("sip_trunk_id") or config.LIVEKIT_SIP_TRUNK_ID
    sip_domain = call_meta.get("twilio_sip_domain") or config.TWILIO_SIP_DOMAIN

    req_kwargs: dict = {
        "room_name": ctx.room.name,
        "sip_call_to": phone,
        "participant_identity": f"sip-{call_meta.get('patient_id', 'patient')}",
        "participant_name": call_meta.get("patient_name") or "Patient",
        "wait_until_answered": True,
    }
    if trunk_id:
        req_kwargs["sip_trunk_id"] = trunk_id
    elif sip_domain:
        from livekit.protocol.sip import SIPOutboundConfig

        req_kwargs["trunk"] = SIPOutboundConfig(
            hostname=sip_domain,
            auth_username=call_meta.get("twilio_sip_username") or config.TWILIO_SIP_USERNAME,
            auth_password=call_meta.get("twilio_sip_password") or config.TWILIO_SIP_PASSWORD,
        )

    await ctx.api.sip.create_sip_participant(api.CreateSIPParticipantRequest(**req_kwargs))
    logger.info("[AGENT] Outbound SIP participant created: %s -> room %s", phone, ctx.room.name)

    await ctx.wait_for_participant(identity=req_kwargs["participant_identity"])
    return req_kwargs["participant_identity"]


async def entrypoint(ctx: JobContext) -> None:
    await ctx.connect()

    vad = ctx.proc.userdata.get("vad") or silero.VAD.load(min_silence_duration=0.5)
    call_meta = _parse_metadata(ctx)
    is_outbound_followup = call_meta.get("call_type") == "outbound_doctor_reminder"

    token = call_meta.get("backend_token")
    if not is_outbound_followup:
        if not token:
            participant = await ctx.wait_for_participant()
            token = _token_from_participant(participant)
        token = token or await login_demo()
        if not token:
            raise RuntimeError(
                "No patient token. The app sets it via /api/voice/token metadata; "
                "for standalone runs set AAYOGYA_DEMO_IDENTIFIER/PASSWORD."
            )

    client = BackendClient(token)
    ctx.add_shutdown_callback(client.aclose)

    profile_task = (
        None if is_outbound_followup else asyncio.create_task(safe(client.get_profile()))
    )

    llm = _make_llm()
    stt = deepgram.STT(model=config.DEEPGRAM_MODEL, language=config.STT_LANGUAGE)
    tts = _make_tts(is_outbound=is_outbound_followup)

    async def _close_plugins() -> None:
        for plugin in (llm, stt, tts):
            try:
                await plugin.aclose()
            except Exception as exc:  # noqa: BLE001
                logger.debug("Plugin close error: %s", exc)

    ctx.add_shutdown_callback(_close_plugins)

    if is_outbound_followup:
        try:
            sip_identity = await _dial_patient(ctx, call_meta)
        except Exception as exc:  # noqa: BLE001 - SipCallError or API error
            logger.error("[AGENT] Outbound dial failed: %s", exc)
            ctx.shutdown()
            return

    turn_opts = {
        "turn_detection": _resolve_turn_detection(),
        "endpointing": {"min_delay": 0.3, "max_delay": 2.5},
        "interruption": {
            "min_duration": 0.8,
            "min_words": 2,
            "resume_false_interruption": False,
            "discard_audio_if_uninterruptible": False,
        },
        "preemptive_generation": {"enabled": True, "preemptive_tts": True},
    }

    session = AgentSession(
        stt=stt,
        llm=llm,
        tts=tts,
        vad=vad,
        turn_handling=turn_opts,
    )

    try:
        from livekit.agents.metrics import log_metrics

        @session.on("metrics_collected")
        def _on_metrics_collected(event):
            try:
                log_metrics(event, logger=logger)
            except Exception as exc:  # noqa: BLE001
                logger.debug("Metrics collection logging error: %s", exc)
    except Exception as exc:  # noqa: BLE001
        logger.debug("Metrics hooks unavailable: %s", exc)

    room_options = build_room_options(is_outbound=is_outbound_followup)

    if is_outbound_followup:
        ended = asyncio.Event()

        @ctx.room.on("participant_disconnected")
        def _on_sip_disconnect(p: rtc.RemoteParticipant) -> None:
            if p.identity == sip_identity:
                ended.set()

        @session.on("close")
        def _on_session_close(_ev) -> None:
            ended.set()

        await start_followup_session(session, client, ctx.room, room_options, call_meta)
        try:
            await asyncio.wait_for(ended.wait(), timeout=config.MAX_OUTBOUND_CALL_SEC)
        except asyncio.TimeoutError:
            logger.warning("[AGENT] Outbound call hit %.0fs cap; closing session.", config.MAX_OUTBOUND_CALL_SEC)
            await session.aclose()
            ctx.shutdown(reason="outbound_call_timeout")
    else:
        raw_profile = await bounded_profile(profile_task)
        profile = normalize_profile(raw_profile if isinstance(raw_profile, dict) else {})
        await start_browser_session(session, client, ctx.room, room_options, profile)


async def bounded_profile(task: asyncio.Task, timeout: float = 1.2) -> dict:
    """Bound greeting delay when the backend profile API is slow or unavailable."""
    try:
        result = await asyncio.wait_for(task, timeout=timeout)
        return result if isinstance(result, dict) and "error" not in result else {}
    except asyncio.TimeoutError:
        return {}


async def start_followup_session(session, client, room, room_options, call_meta: dict) -> None:
    """Start exactly one outbound session after the SIP participant has answered."""
    await session.start(
        agent=DoctorFollowupAssistant(client, call_meta=call_meta),
        room=room,
        room_options=room_options,
    )
    patient_name = call_meta.get("patient_name", "")
    doc_name = call_meta.get("doctor_name", "डॉक्टर")
    when_txt = _lead_time_text(call_meta.get("follow_up_date", ""))
    await session.say(
        f"नमस्ते {patient_name} जी! मैं Aayogya से सहायक बोल रहा हूँ। "
        f"डॉक्टर {doc_name} के साथ आपका चेकअप {when_txt} तय है। "
        "क्या आप जा पाएंगे?",
        allow_interruptions=True,
    )


def build_browser_greeting(profile: dict | None = None) -> str:
    """Return Sahayak's personalized intro dialogue for browser sessions."""
    norm = normalize_profile(profile)
    first_name = norm["name"].split()[0] if norm["name"] else ""
    hello_line = f"Hello {first_name}! 😊" if first_name else "Hello! 😊"
    return (
        f"{hello_line}\n\n"
        "Main Sahayak hoon, aapka apna Health Assistant.\n\n"
        "Main yahan aapki medical reports ko aasaan bhasha mein samjhane aur "
        "aapke health-related sawaalon mein madad karne ke liye hoon.\n\n"
        "Toh bataiye, kya janna chahenge aap ??"
    )


async def start_browser_session(session, client, room, room_options, profile: dict) -> None:
    """Greet the connected patient once with Sahayak's personalized intro."""
    await session.start(
        agent=SahayakAssistant(client, profile=profile),
        room=room,
        room_options=room_options,
    )
    greeting = build_browser_greeting(profile)
    await session.say(greeting, allow_interruptions=True)


def build_agent_server() -> AgentServer:
    """Configure an AgentServer with isolated Windows process workers and dispatch name."""
    srv = AgentServer(
        setup_fnc=prewarm,
        # LiveKit 1.8.3 defaults to THREAD on Windows. Explicit processes isolate
        # concurrent calls from the shared GIL and give each job its own Silero VAD.
        job_executor_type=JobExecutorType.PROCESS,
        num_idle_processes=ServerEnvOption(dev_default=1, prod_default=2),
        # Cold imports on Windows spawn need more headroom than the 10s SDK default.
        initialize_process_timeout=120.0,
    )
    # Rely on LIVEKIT_AGENT_NAME / livekit.toml rather than passing agent_name= in code.
    srv.rtc_session(entrypoint)
    return srv


server = build_agent_server()


if __name__ == "__main__":
    cli.run_app(server)
