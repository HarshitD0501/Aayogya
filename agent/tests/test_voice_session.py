"""Offline checks for browser voice+text session paths, outbound telephony, and latency config."""

import asyncio
import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from livekit.agents import JobExecutorType, JobProcess  # noqa: E402
from livekit.agents.types import NOT_GIVEN  # noqa: E402
from livekit.agents.voice import room_io  # noqa: E402

from voice import (  # noqa: E402
    DoctorFollowupAssistant,
    MultilingualSentenceTokenizer,
    SahayakAssistant,
    _handle_text_input,
    _make_llm,
    bounded_profile,
    build_agent_server,
    build_browser_greeting,
    build_room_options,
    prewarm,
    sanitize_tts_text,
    start_browser_session,
    start_followup_session,
)


class RecordingSession:
    def __init__(self):
        self.started = []
        self.spoken = []
        self.interrupted = 0
        self.generated = []

    async def start(self, **kwargs):
        self.started.append(kwargs)

    async def say(self, text, **kwargs):
        assert len(self.started) == 1, "speech must follow exactly one session start"
        self.spoken.append((text, kwargs))

    async def interrupt(self):
        self.interrupted += 1

    def generate_reply(self, **kwargs):
        self.generated.append(kwargs)


class VoiceSessionTests(unittest.TestCase):
    def test_browser_greeting_uses_custom_intro(self):
        expected_body = (
            "Main Sahayak hoon, aapka apna Health Assistant.\n\n"
            "Main yahan aapki medical reports ko aasaan bhasha mein samjhane aur "
            "aapke health-related sawaalon mein madad karne ke liye hoon.\n\n"
            "Toh bataiye, kya janna chahenge aap ??"
        )
        for lang in ("hi", "en"):
            with self.subTest(lang=lang):
                session = RecordingSession()
                profile = {"name": "Anita Rao", "lang": lang, "plan": "free"}
                asyncio.run(start_browser_session(session, object(), object(), object(), profile))
                self.assertEqual(len(session.started), 1)
                self.assertEqual(len(session.spoken), 1)
                self.assertIsInstance(session.started[0]["agent"], SahayakAssistant)
                self.assertEqual(session.spoken[0][0], f"Hello Anita! 😊\n\n{expected_body}")

        fallback_greeting = build_browser_greeting({"name": "", "lang": "hi"})
        self.assertEqual(fallback_greeting, f"Hello! 😊\n\n{expected_body}")

    def test_sanitize_tts_text_strips_emoji_and_double_punctuation(self):
        raw = build_browser_greeting({"name": "Shanti Devi", "lang": "hi"})
        cleaned = sanitize_tts_text(raw)
        self.assertNotIn("😊", cleaned)
        self.assertNotIn("??", cleaned)
        self.assertTrue(cleaned.startswith("Hello Shanti!"))
        self.assertTrue(cleaned.endswith("Toh bataiye, kya janna chahenge aap?"))

    def test_outbound_greeting_stays_on_outbound_agent(self):
        session = RecordingSession()
        metadata = {"patient_name": "Anita", "doctor_name": "Mehta", "follow_up_date": ""}
        asyncio.run(start_followup_session(session, object(), object(), object(), metadata))
        self.assertEqual(len(session.started), 1)
        self.assertEqual(len(session.spoken), 1)
        self.assertIsInstance(session.started[0]["agent"], DoctorFollowupAssistant)
        self.assertIn("डॉक्टर Mehta", session.spoken[0][0])

    def test_worker_registers_with_dispatch_name(self):
        from config import AGENT_NAME

        server = build_agent_server()
        self.assertEqual(server._agent_name, AGENT_NAME)
        self.assertEqual(server._agent_name_source, "env")

    def test_slow_profile_does_not_hold_greeting(self):
        async def slow_profile():
            await asyncio.sleep(0.1)
            return {"name": "Late"}

        async def scenario():
            task = asyncio.create_task(slow_profile())
            result = await bounded_profile(task, timeout=0.001)
            self.assertEqual(result, {})
            self.assertTrue(task.done())

        asyncio.run(scenario())

    def test_voice_tools_project_concise_records(self):
        class MockClient:
            async def get_medicines(self, include_prices: bool = False):
                return [
                    {
                        "id": 101,
                        "brand": "Dolo 650",
                        "salt": "Paracetamol",
                        "strength": "650mg",
                        "form": "Tablet",
                        "dosage_notation": "1-0-1",
                        "timing": ["morning", "night"],
                        "status": "active",
                        "prescriber_name": "Dr. Sharma",
                        "prices": {"heavy": "data"},
                    }
                ]

            async def list_reports(self, include_prices: bool = False):
                return [
                    {
                        "id": 1,
                        "prescription_date": "2026-10-20",
                        "follow_up_date": "2026-10-27",
                        "prescriber_name": "Dr. Sharma",
                        "prescriber_specialty": "Cardiology",
                        "medicines": [{"brand": "Dolo 650"}, {"brand": "Azithral"}],
                        "raw_ocr": "huge text string...",
                    }
                ]

        assistant = SahayakAssistant(MockClient(), profile={"name": "Anita"})
        meds_json = asyncio.run(assistant.get_my_medicines(None))
        meds = json.loads(meds_json)
        self.assertEqual(len(meds), 1)
        self.assertEqual(meds[0]["brand"], "Dolo 650")
        self.assertEqual(meds[0]["strength"], "650mg")
        self.assertNotIn("prices", meds[0])
        self.assertNotIn("raw_ocr", meds[0])

        reports_json = asyncio.run(assistant.get_prescription_history(None))
        reports = json.loads(reports_json)
        self.assertEqual(len(reports), 1)
        self.assertEqual(reports[0]["prescriber_name"], "Dr. Sharma")
        self.assertEqual(reports[0]["medicines"], ["Dolo 650", "Azithral"])
        self.assertNotIn("raw_ocr", reports[0])

    def test_multilingual_sentence_tokenizer_splits_devanagari_danda(self):
        tok = MultilingualSentenceTokenizer(min_sentence_len=2)
        hindi = "नमस्ते रमेश जी। आपकी दवा एम्लॉन्ग 5.5mg है। कृपया सुबह लें।"
        sents = tok.tokenize(hindi)
        self.assertEqual(len(sents), 3)
        self.assertEqual(sents[0], "नमस्ते रमेश जी।")
        self.assertIn("5.5mg", sents[1])

        english = "Dr. Mehta prescribed Dolo 650mg. Take it after breakfast."
        en_sents = tok.tokenize(english)
        self.assertEqual(len(en_sents), 2)
        self.assertIn("Dr. Mehta", en_sents[0])

    def test_make_llm_omits_slow_thinking_config(self):
        llm = _make_llm()
        self.assertIs(llm._opts.thinking_config, NOT_GIVEN)

    def test_room_options_enable_typed_input_for_browser_only(self):
        browser_opts = build_room_options(is_outbound=False)
        self.assertIsInstance(browser_opts.text_input, room_io.TextInputOptions)
        self.assertIsInstance(browser_opts.text_output, room_io.TextOutputOptions)
        self.assertTrue(browser_opts.text_output.sync_transcription)

        sip_opts = build_room_options(is_outbound=True)
        self.assertFalse(sip_opts.text_input)

    def test_handle_text_input_routes_non_blank_to_session(self):
        session = RecordingSession()

        async def scenario():
            await _handle_text_input(session, SimpleNamespace(text="   "))
            self.assertEqual(session.interrupted, 0)
            self.assertEqual(session.generated, [])

            await _handle_text_input(session, SimpleNamespace(text="  मेरी दवा बताएं  "))
            self.assertEqual(session.interrupted, 1)
            self.assertEqual(session.generated, [{"user_input": "मेरी दवा बताएं"}])

        asyncio.run(scenario())

    def test_prewarm_loads_vad_synchronously(self):
        proc = JobProcess(executor_type=JobExecutorType.PROCESS, user_arguments=None, http_proxy=None)
        prewarm(proc)
        self.assertIn("vad", proc.userdata)
        self.assertIsNotNone(proc.userdata["vad"])
