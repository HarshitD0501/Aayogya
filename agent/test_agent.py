"""Offline self-checks for Sahayak prompt safety, Windows worker configuration,
and per-patient BackendClient auth/routing isolation.

    python test_agent.py      # or: pytest test_agent.py

No network: BackendClient's HTTP is swapped for an httpx.MockTransport that echoes
back the path and Authorization header it received.
"""
from __future__ import annotations

import asyncio
import multiprocessing

import httpx

import prompt
from backend_client import BackendClient, safe
from profile_adapter import build_patient_instructions, normalize_profile


def _process_spawn_probe(result) -> None:
    # Keep top-level module imports free of heavy LiveKit/Google trees so the
    # Windows spawn smoke check verifies OS spawn without 45s+ plugin re-imports.
    result.put("spawn-ok")


def test_prompt_has_safety_rules() -> None:
    p = prompt.SYSTEM_PROMPT.lower()
    for must in ["never diagnose", "108", "not medical advice", "escalation rules"]:
        assert must in p, f"SYSTEM_PROMPT missing safety rule: {must!r}"
    assert "end every clinical-adjacent answer" not in p
    assert "without any doctor disclaimer" in p


def test_worker_isolates_windows_jobs_in_prewarmed_processes() -> None:
    from livekit.agents import JobExecutorType
    from livekit.agents.worker import ServerEnvOption

    import config
    from voice import build_agent_server

    server = build_agent_server()
    assert server._job_executor_type is JobExecutorType.PROCESS
    assert isinstance(server._num_idle_processes, ServerEnvOption)
    assert server._num_idle_processes.dev_default == 1
    assert server._num_idle_processes.prod_default == 2
    assert server._initialize_process_timeout == 120.0
    assert server._agent_name == config.AGENT_NAME

    context = multiprocessing.get_context("spawn")
    result = context.Queue()
    process = context.Process(target=_process_spawn_probe, args=(result,))
    process.start()
    process.join(timeout=15)
    if process.is_alive():
        process.terminate()
        process.join(timeout=5)
        raise AssertionError("Windows spawn smoke check timed out")
    assert process.exitcode == 0
    assert result.get(timeout=2) == "spawn-ok"


def _mock_client(token: str = "tok-123") -> BackendClient:
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["auth"] = request.headers.get("authorization")
        return httpx.Response(200, json={"ok": True, "path": request.url.path})

    http = httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url="http://test")
    client = BackendClient(token, http=http)
    client._seen = seen  # type: ignore[attr-defined]
    return client


async def _run_backend_client_checks() -> None:
    client = BackendClient(
        "tok-abc",
        http=httpx.AsyncClient(
            transport=httpx.MockTransport(
                lambda r: httpx.Response(200, json={"h": r.headers.get("authorization")})
            ),
            base_url="http://test",
        ),
    )
    assert (await client.get_profile())["h"] == "Bearer tok-abc"
    await client.aclose()

    expected = {
        "get_profile": "/api/auth/me",
        "get_medicines": "/api/medicines",
        "check_interactions": "/api/interactions",
        "list_reports": "/api/reports",
    }
    for method, path in expected.items():
        c = _mock_client()
        await getattr(c, method)()
        assert c._seen["path"] == path, f"{method} hit {c._seen['path']}, expected {path}"
        assert c._seen["auth"] == "Bearer tok-123"
        await c.aclose()

    async def boom():
        raise RuntimeError("backend down")

    out = await safe(boom())
    assert isinstance(out, dict) and "error" in out


def test_profile_normalization_and_instruction_safety() -> None:
    p_backend = {"id": "p1", "name": "Ramesh Kumar", "lang": "hi", "plan": "pro"}
    norm = normalize_profile(p_backend)
    assert norm["name"] == "Ramesh Kumar"
    assert norm["lang"] == "hi"
    assert norm["language"] == "hi"
    assert norm["plan"] == "pro"
    assert norm["subscription_plan"] == "pro"
    assert norm["age"] is None
    assert norm["gender"] is None

    instr = build_patient_instructions(prompt.SYSTEM_PROMPT, p_backend)
    assert "You are speaking directly with patient Ramesh Kumar." in instr
    assert "- Preferred language: hi" in instr
    assert "- Subscription plan: pro" in instr
    assert "whichever language they use" in instr
    assert "Not specified" not in instr
    assert "Age:" not in instr
    assert "Gender:" not in instr

    p_legacy = {"name": "Priya", "language": "en", "subscription_plan": "free", "age": 30, "gender": "female"}
    norm_leg = normalize_profile(p_legacy)
    assert norm_leg["lang"] == "en"
    assert norm_leg["plan"] == "free"
    assert norm_leg["age"] == 30
    assert norm_leg["gender"] == "female"

    instr_leg = build_patient_instructions(prompt.SYSTEM_PROMPT, p_legacy)
    assert "You are speaking directly with patient Priya." in instr_leg
    assert "- Age: 30" in instr_leg
    assert "- Gender: female" in instr_leg
    assert "- Preferred language: en" in instr_leg
    assert "- Subscription plan: free" in instr_leg

    empty = normalize_profile(None)
    assert empty["lang"] in ("hi", "en")
    assert empty["plan"] == "free"
    assert "PATIENT CONTEXT" not in build_patient_instructions(prompt.SYSTEM_PROMPT, None)


def test_backend_client() -> None:
    asyncio.run(_run_backend_client_checks())


if __name__ == "__main__":
    test_prompt_has_safety_rules()
    test_profile_normalization_and_instruction_safety()
    test_worker_isolates_windows_jobs_in_prewarmed_processes()
    test_backend_client()
    print("ok — prompt safety rules present, profile normalization verified, BackendClient auth + routing correct")
