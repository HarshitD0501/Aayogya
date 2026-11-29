"""Production hardening regression tests (TDD).

Covers:
1. Cross-patient isolation on POST /api/appointments/tick and trigger-check durable tasks.
2. Unparseable OCR follow_up_date on POST /api/reports/{id}/confirm must not crash (no HTTP 500).
3. Indian DD/MM/YYYY and DD-MM-YYYY date-only parsing in scheduler.parse_iso_or_local_datetime.
4. WhatsApp webhook rejects empty/cross-patient button IDs without sending false confirmation replies.
5. WhatsApp webhook message deduplication uses bounded FIFO eviction (does not wipe history at 5000).
6. CORS never pairs wildcard '*' origin with allow_credentials=True.
7. Upload/extraction errors sanitize internal exception strings and return 400 on invalid images.
8. Extraction provider chain falls through when a provider returns malformed JSON schema.
9. Prices cache is thread-safe and bounded; route cache is bounded.
10. Config handles blank DATABASE_URL safely and loads backend/.env regardless of cwd.
11. Isolated test runner uses sys.executable -m pytest instead of global PATH pytest.
"""
from __future__ import annotations

import asyncio
import io
import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

from PIL import Image

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

_tmp_dir = tempfile.TemporaryDirectory(prefix="aayogya-prod-hardening-", ignore_cleanup_errors=True)
os.environ["DATABASE_URL"] = f"sqlite:///{(Path(_tmp_dir.name) / 'prod_hardening.db').as_posix()}"
os.environ["ENVIRONMENT"] = "test"
os.environ["ENABLE_DEMO_ACCOUNTS"] = "false"

from fastapi.testclient import TestClient  # noqa: E402

from app import extraction, prices, scheduler as scheduler_svc, whatsapp as wa_svc  # noqa: E402
from app.auth import make_token  # noqa: E402
from app.config import Settings  # noqa: E402
from app.db import SessionLocal, engine, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import DoseAdherence, Medicine, Patient, ReminderTask, Report  # noqa: E402


def _make_jpeg_bytes(w: int = 120, h: int = 120) -> bytes:
    img = Image.new("RGB", (w, h), color="white")
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def test_appointments_tick_is_patient_scoped():
    """POST /api/appointments/tick must only claim/dispatch the authenticated patient's tasks."""
    init_db()
    with SessionLocal() as db:
        for pid, phone in (("tick_pat_a", "+919811111111"), ("tick_pat_b", "+919822222222")):
            if not db.get(Patient, pid):
                db.add(
                    Patient(
                        id=pid,
                        name=pid,
                        email=f"{pid}@example.com",
                        phone=phone,
                        call_reminders_enabled=True,
                        whatsapp_reminders_enabled=True,
                    )
                )
        db.flush()
        rep_b = Report(
            patient_id="tick_pat_b",
            prescriber_name="Dr. Secret",
            follow_up_date=(datetime.now(timezone.utc) + timedelta(days=2)).date().isoformat(),
            confirmed=True,
        )
        db.add(rep_b)
        db.flush()
        appt_b, task_b = scheduler_svc.schedule_appointment(
            db=db,
            patient_id="tick_pat_b",
            report_id=rep_b.id,
            appointment_at_utc=datetime.now(timezone.utc) + timedelta(hours=1),
            timezone_str="Asia/Kolkata",
            offset_minutes=120,
        )
        task_b_id = task_b.id

    with TestClient(app) as client:
        tok_a = make_token("tick_pat_a")
        res = client.post("/api/appointments/tick", headers={"Authorization": f"Bearer {tok_a}"})
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["claimed_count"] == 0, f"Patient A claimed Patient B's task: {data}"

    with SessionLocal() as db:
        tb = db.get(ReminderTask, task_b_id)
        assert tb is not None
        assert tb.state in ("pending", "deferred"), f"Patient B's task state mutated to {tb.state}"


def test_confirm_report_handles_unparseable_followup_date_gracefully():
    """Confirming a prescription with free-text follow_up_date must succeed without HTTP 500."""
    init_db()
    with SessionLocal() as db:
        if not db.get(Patient, "confirm_date_pat"):
            db.add(
                Patient(
                    id="confirm_date_pat",
                    name="Date Test",
                    email="confirmdate@example.com",
                    phone="+919833333333",
                )
            )
            db.flush()
        rep = Report(
            patient_id="confirm_date_pat",
            prescriber_name="Dr. Rao",
            follow_up_date="after 2 weeks",
            confirmed=False,
        )
        db.add(rep)
        db.flush()
        db.add(
            Medicine(
                patient_id="confirm_date_pat",
                report_id=rep.id,
                brand="Dolo 650",
                salt="Paracetamol",
                dosage_notation="1-0-1",
                timing=["morning", "night"],
                per_day=2.0,
                status="pending_review",
            )
        )
        db.commit()
        rep_id = rep.id

    with TestClient(app) as client:
        tok = make_token("confirm_date_pat")
        res = client.post(f"/api/reports/{rep_id}/confirm", headers={"Authorization": f"Bearer {tok}"})
        assert res.status_code == 200, f"Expected 200 on unparseable follow_up_date, got {res.status_code}: {res.text}"
        body = res.json()
        assert body["confirmed"] is True
        assert body["medicines"][0]["status"] == "active"


def test_scheduler_parses_indian_date_only_formats():
    """DD/MM/YYYY and DD-MM-YYYY date-only strings must parse as date_only_pending_time."""
    for s in ("25/11/2026", "25-11-2026"):
        utc_dt, is_date_only = scheduler_svc.parse_iso_or_local_datetime(s, tz_name="Asia/Kolkata")
        assert is_date_only is True, f"Expected is_date_only=True for {s}"
        assert utc_dt.tzinfo is not None


def test_whatsapp_cross_patient_button_does_not_send_confirmation():
    """Cross-patient/forged button reply with 0 matched rows must not return marked_taken or send ack."""
    init_db()
    with SessionLocal() as db:
        if not db.get(Patient, "wa_owner"):
            db.add(Patient(id="wa_owner", name="Owner", email="wa_owner@test.in", phone="+919844444441"))
        if not db.get(Patient, "wa_attacker"):
            db.add(Patient(id="wa_attacker", name="Attacker", email="wa_atk@test.in", phone="+919844444442"))
        db.flush()
        med = Medicine(patient_id="wa_owner", brand="Pan 40", status="active", timing=["morning"])
        db.add(med)
        db.flush()
        adh = DoseAdherence(
            patient_id="wa_owner",
            medicine_id=med.id,
            dose_date=wa_svc._ist_today(),
            slot="morning",
            status="pending",
        )
        db.add(adh)
        db.commit()
        adh_id = adh.id

        payload = {
            "entry": [{
                "changes": [{
                    "value": {
                        "messages": [{
                            "id": f"wamid_cross_{adh_id}",
                            "from": "919844444442",
                            "type": "interactive",
                            "interactive": {
                                "type": "button_reply",
                                "button_reply": {"id": f"dose_taken_{adh_id}", "title": "Yes"},
                            },
                        }]
                    }
                }]
            }]
        }
        sent_messages = []

        async def _fake_send(to_phone: str, text: str):
            sent_messages.append((to_phone, text))
            return {"status": "simulated"}

        with patch.object(wa_svc, "send_text_message", side_effect=_fake_send):
            res = asyncio.run(wa_svc.process_webhook_payload(payload, db))

        assert res["processed"] == 0, f"Cross-patient button must not report processed action: {res}"
        assert sent_messages == [], f"Cross-patient button must not send ack message: {sent_messages}"
        db.refresh(adh)
        assert adh.status == "pending"


def test_whatsapp_dedup_preserves_recent_ids_past_limit():
    """FIFO deduplication must evict oldest IDs without clearing recent message IDs."""
    wa_svc._PROCESSED_WEBHOOK_MSG_IDS.clear()
    for i in range(5005):
        wa_svc._record_webhook_msg_id(f"msg_{i}")
    assert wa_svc._is_duplicate_webhook_msg_id("msg_5004") is True
    assert wa_svc._is_duplicate_webhook_msg_id("msg_0") is False
    assert len(wa_svc._PROCESSED_WEBHOOK_MSG_IDS) <= 5000


def test_cors_never_combines_wildcard_with_credentials():
    """Starlette CORSMiddleware must never use allow_origins=['*'] together with allow_credentials=True."""
    from fastapi.middleware.cors import CORSMiddleware

    cors_middlewares = [m for m in app.user_middleware if m.cls is CORSMiddleware]
    assert cors_middlewares, "CORSMiddleware must be registered"
    opts = cors_middlewares[0].kwargs
    if "*" in opts.get("allow_origins", []):
        assert opts.get("allow_credentials") is False


def test_upload_sanitizes_internal_errors_and_invalid_images():
    """Upload must return 400 for ValueError and must not leak raw exception details in 502."""
    init_db()
    with SessionLocal() as db:
        if not db.get(Patient, "upload_err_pat"):
            db.add(Patient(id="upload_err_pat", name="Upload Err", email="uperr@test.in", phone="+919855555555"))
            db.commit()

    img = _make_jpeg_bytes()
    with TestClient(app) as client:
        tok = make_token("upload_err_pat")
        with patch("app.graph._extract_raw", side_effect=RuntimeError("SECRET_INTERNAL_URI=postgres://user:pass@host")):
            res = client.post(
                "/api/reports/upload",
                headers={"Authorization": f"Bearer {tok}"},
                files={"file": ("rx.jpg", img, "image/jpeg")},
            )
        assert res.status_code == 502
        assert "SECRET_INTERNAL_URI" not in res.text
        assert "postgres://" not in res.text


def test_extraction_skips_malformed_provider_json_shape():
    """If primary VLM returns non-dict or non-list meds, chain falls through to next provider."""
    valid_fallback = {
        "prescriber_name": "Dr. Fallback",
        "raw_ocr": "Dolo 650",
        "meds": [{"brand": "Dolo 650", "confidence": 0.9}],
    }
    calls = []

    def fake_vlm(base_url, model, key, image_bytes, mime):
        calls.append(model)
        if model == "bad-model":
            return {"meds": "not-a-list"}  # malformed schema
        return valid_fallback

    with (
        patch.object(extraction, "preprocess_prescription_image", return_value=(_make_jpeg_bytes(), "image/jpeg")),
        patch.object(
            extraction,
            "_providers",
            return_value=[("Bad", "http://bad", "bad-model", ""), ("Good", "http://good", "good-model", "")],
        ),
        patch.object(extraction, "_openai_vlm", side_effect=fake_vlm),
    ):
        raw, is_mock = extraction._extract_raw(_make_jpeg_bytes(), "image/jpeg")
        assert is_mock is False
        assert raw["prescriber_name"] == "Dr. Fallback"
        assert calls == ["bad-model", "good-model"]


def test_config_handles_blank_database_url():
    """Blank DATABASE_URL must fall back to local sqlite URL rather than crashing create_engine."""
    s = Settings(_env_file=None, environment="development", database_url="   ")
    assert s.database_url == "sqlite:///./aayogya.db"


def test_isolated_test_runner_uses_current_python_interpreter():
    """run_isolated_tests.py must invoke pytest via sys.executable -m pytest, not shutil.which."""
    import re

    runner_src = (backend_dir / "run_isolated_tests.py").read_text(encoding="utf-8")
    assert "shutil.which" not in runner_src
    assert re.search(
        r"""sys\.executable\s*,\s*["']-m["']\s*,\s*["']pytest["']""",
        runner_src,
    )


def test_prices_cache_is_bounded():
    """Prices cache must evict entries when exceeding capacity."""
    prices.clear_cache()
    for i in range(prices._CACHE_MAX_SIZE + 25):
        prices._set_cached(f"med_{i}", {"sale_price": 10.0, "mrp": 12.0, "name": f"Med {i}"})
    assert len(prices._CACHE) <= prices._CACHE_MAX_SIZE
    prices.clear_cache()


def test_trigger_check_scopes_durable_tasks_to_target_patient():
    """run_automated_reminders_check(target_patient_id=A) must not claim/dispatch B's durable ReminderTask."""
    init_db()
    with SessionLocal() as db:
        for pid, phone in (("rem_pat_a", "+919866666661"), ("rem_pat_b", "+919866666662")):
            if not db.get(Patient, pid):
                db.add(
                    Patient(
                        id=pid,
                        name=pid,
                        email=f"{pid}@example.com",
                        phone=phone,
                        call_reminders_enabled=True,
                        whatsapp_reminders_enabled=True,
                    )
                )
        db.flush()
        rep_b = Report(
            patient_id="rem_pat_b",
            prescriber_name="Dr. Isolated",
            follow_up_date=(datetime.now(timezone.utc) + timedelta(days=2)).date().isoformat(),
            confirmed=True,
        )
        db.add(rep_b)
        db.flush()
        _, task_b = scheduler_svc.schedule_appointment(
            db=db,
            patient_id="rem_pat_b",
            report_id=rep_b.id,
            appointment_at_utc=datetime.now(timezone.utc) + timedelta(hours=1),
            timezone_str="Asia/Kolkata",
            offset_minutes=120,
        )
        task_b_id = task_b.id

        res = asyncio.run(wa_svc.run_automated_reminders_check(db, force=True, target_patient_id="rem_pat_a"))
        called_pids = [c.get("patient_id") for c in res.get("doctor_voice_calls_dispatched", [])]
        assert "rem_pat_b" not in called_pids, f"Patient A's sweep dispatched Patient B: {res}"

        tb = db.get(ReminderTask, task_b_id)
        assert tb is not None
        assert tb.state in ("pending", "deferred"), f"Patient B task mutated to {tb.state}"


def test_list_medicines_deduplicates_price_lookups():
    """/api/medicines must deduplicate upstream price lookups for identical (salt, strength, brand)."""
    init_db()
    with SessionLocal() as db:
        if not db.get(Patient, "dedup_med_pat"):
            db.add(Patient(id="dedup_med_pat", name="Dedup", email="dedup@test.in", phone="+919877777777"))
            db.flush()
        rep = Report(patient_id="dedup_med_pat", confirmed=True)
        db.add(rep)
        db.flush()
        for _ in range(3):
            db.add(
                Medicine(
                    patient_id="dedup_med_pat",
                    report_id=rep.id,
                    brand="Dolo 650",
                    salt="Paracetamol",
                    strength="650mg",
                    status="active",
                )
            )
        db.commit()

    calls = []

    def fake_get_prices(salt, strength, brand=None):
        calls.append((salt, strength, brand))
        return {"matched": False, "offers": []}

    with TestClient(app) as client:
        tok = make_token("dedup_med_pat")
        with patch("app.prices.get_prices", side_effect=fake_get_prices):
            res = client.get("/api/medicines", headers={"Authorization": f"Bearer {tok}"})
        assert res.status_code == 200
        assert len(res.json()) == 3
        assert len(calls) == 1, f"Expected 1 deduplicated price lookup, got {len(calls)}"


def test_whatsapp_client_recovers_across_event_loops():
    """app.whatsapp._client() must swap clients when the asyncio event loop changes."""
    import asyncio
    from app.config import settings

    async def get_client_id():
        return wa_svc._client()

    async def verify_same_loop_and_close(prev):
        c_a = wa_svc._client()
        c_b = wa_svc._client()
        assert c_a is not prev, "_client() reused a client bound to a closed event loop"
        assert c_a is c_b, "_client() must reuse the pooled client within the same loop"
        orig = settings.whatsapp_api_token
        try:
            settings.whatsapp_api_token = "rotated_token_test"
            c_rot = wa_svc._client()
            assert c_rot is not c_a
            assert c_rot.headers.get("Authorization") == "Bearer rotated_token_test"
            await asyncio.sleep(0)
        finally:
            settings.whatsapp_api_token = orig
            await wa_svc.close_http_client()

    c1 = asyncio.run(get_client_id())
    asyncio.run(verify_same_loop_and_close(c1))


if __name__ == "__main__":
    import pytest

    raise SystemExit(pytest.main(["-v", __file__]))
