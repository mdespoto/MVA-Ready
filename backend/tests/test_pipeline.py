"""Unit tests run anywhere; DB tests need DATABASE_URL pointing at an empty scratch database."""
import json
import os
from datetime import date, datetime, timezone
from types import SimpleNamespace

import pytest

from app.classifier.llm import UNMAPPED, Candidate, ClaudeClassifier, ProposedEntry, build_output_schema
from app.ingest import IngestEvent, anonymize, match_client

ORG = "00000000-0000-0000-0000-000000000001"


def _ev(**kw):
    base = dict(org_id=ORG, user_email="ana@racunovodstvo-demo.hr", source="EMAIL",
                occurred_at=datetime(2026, 12, 1, 9, tzinfo=timezone.utc))
    return IngestEvent(**{**base, **kw})


# ------------------------------------------------------------------ ingestion
def test_anonymize_drops_body_and_masks_identifiers():
    ev = _ev(subject="Račun za OIB 12345678903, zovite 091 234 5678", body="tajni sadržaj",
             sender="ivan.horvat@klijent.hr", recipients=["ana@racunovodstvo-demo.hr"])
    md = anonymize(ev, None)
    blob = json.dumps(md, ensure_ascii=False)
    assert "tajni" not in blob and "ivan.horvat" not in blob and "12345678903" not in blob
    assert md["subject"] == "Račun za OIB [OIB], zovite [PHONE]"
    assert md["domains"] == ["klijent.hr", "racunovodstvo-demo.hr"]


def test_client_match_domain_beats_keyword_and_ignores_own_domain():
    clients = [{"id": "a", "domain_keywords": ["racunovodstvo-demo.hr"]},
               {"id": "b", "domain_keywords": ["98765432106"]},
               {"id": "c", "domain_keywords": ["@technova.io"]}]
    ev = _ev(sender="cfo@technova.io", recipients=["ana@racunovodstvo-demo.hr"], body="OIB 98765432106")
    assert match_client(ev, clients, ["racunovodstvo-demo.hr"]) == {
        "client_id": "c", "matched_on": "domain", "keyword": "technova.io"}
    ev2 = _ev(sender="x@gmail.com", body="za OIB 98765432106")
    assert match_client(ev2, clients, ["racunovodstvo-demo.hr"])["client_id"] == "b"


# ------------------------------------------------------------------ classifier
CANDS = [Candidate("VAT_RETURN_SUBMIT", "Predaja PDV obrasca", "...", ["PDV"], "return", "OPERATIVE", "PROFIT")]


def test_schema_restricts_task_codes_to_candidates():
    s = build_output_schema(["VAT_RETURN_SUBMIT"])
    assert s["properties"]["entries"]["items"]["properties"]["task_code"]["enum"] == ["VAT_RETURN_SUBMIT", UNMAPPED]


class _FakeMessages:
    def __init__(self, payload, stop_reason="end_turn"):
        self.payload, self.stop_reason, self.kwargs = payload, stop_reason, None

    def create(self, **kwargs):
        self.kwargs = kwargs
        return SimpleNamespace(stop_reason=self.stop_reason,
                               content=[SimpleNamespace(type="text", text=json.dumps(self.payload))])


def _fake_client(payload, stop_reason="end_turn"):
    m = _FakeMessages(payload, stop_reason)
    return SimpleNamespace(beta=SimpleNamespace(messages=m)), m


def test_claude_classifier_request_and_parse():
    client, m = _fake_client({"entries": [
        {"task_code": "VAT_RETURN_SUBMIT", "volume": 2, "confidence": 0.95, "rationale": "PDV xml"}]})
    clf = ClaudeClassifier(client=client)
    event = {"source": "EMAIL", "direction": "OUTBOUND",
             "metadata": {"subject": "PDV 11/2026", "client_match": {"client_id": "x"}, "had_body": True}}
    out = clf.classify(event, CANDS, "TechNova")
    assert out == [ProposedEntry("VAT_RETURN_SUBMIT", 2, 0.95, "PDV xml")]
    fmt = m.kwargs["output_config"]["format"]
    assert fmt["type"] == "json_schema"
    assert "client_match" not in m.kwargs["messages"][0]["content"]  # internal ids never sent to the model


def test_claude_classifier_raises_on_refusal():
    client, _ = _fake_client({}, stop_reason="refusal")
    with pytest.raises(RuntimeError):
        ClaudeClassifier(client=client).classify({"source": "EMAIL", "metadata": {}}, CANDS, None)


# ------------------------------------------------------------------ DB end-to-end
needs_db = pytest.mark.skipif(not os.environ.get("DATABASE_URL"), reason="DATABASE_URL not set")


class _ScriptedClassifier:
    """Deterministic stand-in for Claude: maps by subject keywords."""
    version = "test"

    def classify(self, event, candidates, client_name):
        s = (event["metadata"].get("subject") or "").lower()
        codes = {c.code for c in candidates}
        out = []
        if "pdv" in s and "VAT_RETURN_SUBMIT" in codes:
            out.append(ProposedEntry("VAT_RETURN_SUBMIT", 1, 0.95, "pdv"))
        if "dostavite" in s and "DOCS_REQUEST" in codes:
            out.append(ProposedEntry("DOCS_REQUEST", 1, 0.9, "docs"))
        if "pitanje" in s or "upit" in s:
            out.append(ProposedEntry("CLIENT_QUERY_REPLY", 1, 0.7, "reply"))
        return out or [ProposedEntry(UNMAPPED, 1, 0, "")]


@needs_db
def test_end_to_end_pipeline_loops_and_reports():
    from app import reports
    from app.classifier.pipeline import process_pending
    from app.db import connect
    from app.ingest import ingest
    from scripts.seed_catalog import main as seed_catalog
    from scripts.simulate_day import generate, seed_tenant
    from pathlib import Path

    schema = (Path(__file__).resolve().parents[1] / "db" / "schema.sql").read_text()
    with connect() as conn:
        conn.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
        conn.execute(schema)
        conn.commit()
    seed_catalog(Path(__file__).resolve().parents[1] / "catalog")
    seed_tenant()

    with connect() as conn:
        events = [IngestEvent(**e) for e in generate()]
        assert ingest(conn, events)["inserted"] == 50
        assert ingest(conn, events)["duplicates"] == 50          # idempotent re-delivery
        stats = process_pending(conn, _ScriptedClassifier(), 100)
        assert stats["claimed"] == 50 and stats["failed"] == 0

        cur = conn.execute("SELECT * FROM work_loops WHERE thread_key='T-q1'")
        loop = cur.fetchone()
        # in 08:00+90 -> ask docs 150 (60 min ours) -> client 330 (180 theirs) -> answer 380 (50 ours)
        assert loop["state"] == "DELIVERED"
        assert float(loop["our_minutes"]) == 110 and float(loop["client_minutes"]) == 180

        vat = conn.execute(
            """SELECT ve.*, c.name FROM value_entries ve JOIN task_definitions t ON t.id=ve.task_definition_id
               JOIN clients c ON c.id=ve.client_id WHERE t.code='VAT_RETURN_SUBMIT'""").fetchall()
        assert len(vat) == 1 and vat[0]["name"] == "TechNova d.o.o."
        assert float(vat[0]["calculated_points"]) == 3.0 and vat[0]["status"] == "APPROVED"

        rows = {r["name"]: r for r in reports.client_profitability(conn, ORG, date(2026, 12, 1))}
        tn = conn.execute(
            """SELECT sum(ve.calculated_points) p, sum(ve.estimated_minutes/60.0*u.hourly_internal_cost) cost
               FROM value_entries ve JOIN users u ON u.id=ve.user_id JOIN clients c ON c.id=ve.client_id
               WHERE c.name='TechNova d.o.o.'""").fetchone()
        assert rows["TechNova d.o.o."]["points"] == tn["p"]
        assert float(rows["TechNova d.o.o."]["estimated_cost"]) == round(float(tn["cost"]), 2)
        assert float(rows["TechNova d.o.o."]["margin"]) == round(900 - float(tn["cost"]), 2)

        approved_only = {r["name"]: r for r in
                         reports.client_profitability(conn, ORG, date(2026, 12, 1), include_pending=False)}
        assert float(approved_only["Pekara Klas d.o.o."]["points"]) < float(rows["Pekara Klas d.o.o."]["points"])
