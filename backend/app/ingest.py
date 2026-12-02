"""Module 1 — Ingestion.

Contract: whatever arrives (webhook, cron pull, manual JSON) is converted to
an IngestEvent, matched against the org's clients *while the full text is
still in memory*, then anonymized. The body is never written to the DB.
"""
from __future__ import annotations

import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field


class Attachment(BaseModel):
    name: str
    size_bytes: int | None = None


class IngestEvent(BaseModel):
    org_id: UUID
    user_email: str
    source: Literal["EMAIL", "CALENDAR", "ERP_LOG", "TASK_TOOL", "MANUAL"]
    external_id: str | None = None          # idempotency key from the source system
    thread_key: str | None = None           # conversation/ticket id (open-loop tracking)
    occurred_at: datetime
    direction: Literal["INBOUND", "OUTBOUND", "INTERNAL"] | None = None
    subject: str | None = None
    body: str | None = None                 # used for matching only, NEVER stored
    sender: str | None = None
    recipients: list[str] = Field(default_factory=list)
    attachments: list[Attachment] = Field(default_factory=list)
    item_count: int | None = None           # ERP: documents posted, Calendar: attendees, ...
    duration_minutes: int | None = None     # calendar events
    extra: dict = Field(default_factory=dict)  # source-specific, already non-personal


# ---------------------------------------------------------------- anonymization
_EMAIL = re.compile(r"[\w.+-]+@([\w-]+\.)+[\w-]+")
_IBAN = re.compile(r"\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b")
_OIB = re.compile(r"\b\d{11}\b")
_PHONE = re.compile(r"(?<!\d)(\+?\d[\d /-]{7,}\d)(?!\d)")


def mask_text(text: str | None) -> str | None:
    if not text:
        return text
    text = _EMAIL.sub("[EMAIL]", text)
    text = _IBAN.sub("[IBAN]", text)
    text = _OIB.sub("[OIB]", text)
    text = _PHONE.sub("[PHONE]", text)
    return text[:300]


def domain_of(address: str) -> str:
    return address.rsplit("@", 1)[-1].lower().strip(" >")


def anonymize(ev: IngestEvent, client_match: dict | None) -> dict:
    """Keep context (domains, subject skeleton, attachment names, counts), drop identities and body."""
    participants = ([ev.sender] if ev.sender else []) + ev.recipients
    return {
        "subject": mask_text(ev.subject),
        "domains": sorted({domain_of(p) for p in participants if "@" in p}),
        "attachments": [
            {"name": mask_text(a.name), "ext": a.name.rsplit(".", 1)[-1].lower() if "." in a.name else None}
            for a in ev.attachments
        ],
        "attachment_count": len(ev.attachments),
        "item_count": ev.item_count,
        "duration_minutes": ev.duration_minutes,
        "had_body": bool(ev.body),
        "client_match": client_match,
        "extra": ev.extra,
    }


# ---------------------------------------------------------------- entity matching
def match_client(ev: IngestEvent, clients: list[dict], own_domains: list[str]) -> dict | None:
    """Deterministic client match. Domain match beats keyword match.

    Runs on the *raw* event so OIBs / project names in the body can be used,
    and the result (client id + which rule hit) is all that is persisted.
    """
    own = {d.lower() for d in own_domains}
    participants = ([ev.sender] if ev.sender else []) + ev.recipients
    ext_domains = {domain_of(p) for p in participants if "@" in p} - own
    haystack = " ".join(
        filter(None, [ev.subject, ev.body, *[a.name for a in ev.attachments], str(ev.extra or "")])
    ).lower()

    best = None
    for c in clients:
        for kw in c["domain_keywords"]:
            k = kw.lower().lstrip("@")
            if k in ext_domains:
                return {"client_id": str(c["id"]), "matched_on": "domain", "keyword": k}
            if best is None and len(k) >= 4 and k in haystack:
                best = {"client_id": str(c["id"]), "matched_on": "keyword", "keyword": k}
    return best


# ---------------------------------------------------------------- persistence
def ingest(conn, events: list[IngestEvent]) -> dict:
    inserted, duplicates, unknown_users = 0, 0, []
    cache: dict[UUID, tuple[list, list]] = {}
    with conn.cursor() as cur:
        for ev in events:
            if ev.org_id not in cache:
                cur.execute("SELECT own_domains FROM organizations WHERE id=%s", (ev.org_id,))
                org = cur.fetchone()
                if not org:
                    raise ValueError(f"unknown org {ev.org_id}")
                cur.execute(
                    "SELECT id, domain_keywords FROM clients WHERE org_id=%s AND is_active", (ev.org_id,)
                )
                cache[ev.org_id] = (org["own_domains"], cur.fetchall())
            own_domains, clients = cache[ev.org_id]

            cur.execute("SELECT id FROM users WHERE org_id=%s AND lower(email)=lower(%s)", (ev.org_id, ev.user_email))
            u = cur.fetchone()
            if not u:
                unknown_users.append(ev.user_email)
                continue

            meta = anonymize(ev, match_client(ev, clients, own_domains))
            cur.execute(
                """INSERT INTO raw_events (org_id, user_id, source, external_id, thread_key,
                                           direction, occurred_at, metadata)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
                   ON CONFLICT (org_id, source, external_id) DO NOTHING""",
                (ev.org_id, u["id"], ev.source, ev.external_id, ev.thread_key,
                 ev.direction, ev.occurred_at, Jsonb(meta)),
            )
            if cur.rowcount:
                inserted += 1
            else:
                duplicates += 1
    conn.commit()
    return {"inserted": inserted, "duplicates": duplicates, "unknown_users": sorted(set(unknown_users))}
