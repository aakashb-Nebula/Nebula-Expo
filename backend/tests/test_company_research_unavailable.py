"""When the live company research service fails (quota exhausted, no network), a company is not reported as having
"no authoritative public sources", and the failure is not remembered: the next visitor of that company tries again."""
from types import SimpleNamespace

from app.agents.company_understanding import company_understanding_agent
from app.services.company_researcher import company_researcher

NAME = "Zyqtrel Imaginary Works 4471"   # not in any company list or cache


class Quota(Exception):
    pass


def test_a_failed_research_call_is_unavailable_and_not_cached(monkeypatch):
    calls = []

    def fail(**_):
        calls.append(1)
        raise Quota("429 RESOURCE_EXHAUSTED. You exceeded your current quota")

    monkeypatch.setattr(company_researcher, "gemini_client", SimpleNamespace(models=SimpleNamespace(generate_content=fail)))
    company_researcher._dynamic_cache.pop(NAME.lower(), None)
    first = company_researcher.research_company_dynamically_sync(NAME)
    assert first["verifiable"] is False and first["unavailable"] is True
    assert "quota exhausted" in first["reason"] and "No authoritative" not in first["reason"]
    assert NAME.lower() not in company_researcher._dynamic_cache, "a service failure is never remembered"
    company_researcher.research_company_dynamically_sync(NAME)
    assert len(calls) == 2, "the next visitor tries the research again"


def test_identification_says_the_research_is_unavailable(monkeypatch):
    def fail(**_):
        raise ConnectionError("network down")

    monkeypatch.setattr(company_researcher, "gemini_client", SimpleNamespace(models=SimpleNamespace(generate_content=fail)))
    company_researcher._dynamic_cache.pop(NAME.lower(), None)
    res = company_understanding_agent.resolve_identity(company_name=NAME)
    assert res.resolved is False
    assert "unavailable" in (res.message or "") and "ConnectionError" in res.message
