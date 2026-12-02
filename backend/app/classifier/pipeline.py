"""Module 2 — worker loop: raw_events (PENDING) -> value_entries.

Safe to run in several processes at once (FOR UPDATE SKIP LOCKED); a Celery
task or a cron job just calls `process_pending` in a loop.
"""
from __future__ import annotations

import logging

from .. import config
from ..loops import update_loop
from .llm import UNMAPPED, Candidate, Classifier

log = logging.getLogger(__name__)


def _claim(conn, limit: int) -> list[dict]:
    with conn.cursor() as cur:
        cur.execute(
            """UPDATE raw_events SET state='PROCESSING', attempts = attempts + 1
               WHERE id IN (SELECT id FROM raw_events WHERE state='PENDING'
                            ORDER BY occurred_at LIMIT %s FOR UPDATE SKIP LOCKED)
               RETURNING *""",
            (limit,),
        )
        rows = cur.fetchall()
    conn.commit()
    return sorted(rows, key=lambda r: r["occurred_at"])  # loops need chronological order


def _candidates(conn, user_id) -> dict[str, dict]:
    with conn.cursor() as cur:
        cur.execute(
            """SELECT t.*, r.category AS role_category
               FROM task_definitions t
               JOIN user_roles ur ON ur.role_id = t.role_id
               JOIN roles r ON r.id = t.role_id
               WHERE ur.user_id = %s AND t.is_active
               ORDER BY t.code""",
            (user_id,),
        )
        return {r["code"]: r for r in cur.fetchall()}


def process_event(conn, ev: dict, classifier: Classifier) -> int:
    tasks = _candidates(conn, ev["user_id"])
    if not tasks:
        _finish(conn, ev["id"], "SKIPPED", "user has no roles assigned")
        return 0

    match = ev["metadata"].get("client_match") or {}
    client_id, client_name = match.get("client_id"), None
    if client_id:
        with conn.cursor() as cur:
            cur.execute("SELECT name FROM clients WHERE id=%s", (client_id,))
            client_name = cur.fetchone()["name"]

    candidates = [
        Candidate(t["code"], t["title"], t["description"], t["signals"], t["volume_unit"],
                  t["layer"], t["role_category"])
        for t in tasks.values()
    ]
    proposals = classifier.classify(ev, candidates, client_name)

    written = 0
    task_codes = []
    with conn.cursor() as cur:
        for p in proposals:
            if p.task_code == UNMAPPED or p.task_code not in tasks:
                continue
            t = tasks[p.task_code]
            volume = max(1.0, min(float(p.volume), config.MAX_VOLUME_PER_EVENT))
            conf = max(0.0, min(float(p.confidence), 1.0))
            weight = float(t["complexity_weight"])
            status = "APPROVED" if conf >= config.AUTO_APPROVE_CONFIDENCE else "PENDING_APPROVAL"
            # internal (NON_PROFIT) tasks are never billed to a client even if a client domain was on CC
            entry_client = client_id if t["role_category"] == "PROFIT" else None
            cur.execute(
                """INSERT INTO value_entries
                     (org_id, raw_event_id, user_id, client_id, task_definition_id, volume,
                      weight_snapshot, calculated_points, estimated_minutes, confidence,
                      classifier_version, rationale, status, occurred_at)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                   ON CONFLICT (raw_event_id, task_definition_id) DO NOTHING""",
                (ev["org_id"], ev["id"], ev["user_id"], entry_client, t["id"], volume,
                 weight, round(weight * volume, 2), round(float(t["standard_minutes"]) * volume, 1),
                 conf, classifier.version, p.rationale[:500], status, ev["occurred_at"]),
            )
            written += cur.rowcount
            task_codes.append(p.task_code)

    update_loop(conn, ev, client_id, task_codes)
    _finish(conn, ev["id"], "DONE", None if written else "no task mapped")
    return written


def _finish(conn, event_id, state: str, note: str | None):
    with conn.cursor() as cur:
        cur.execute("UPDATE raw_events SET state=%s, last_error=%s WHERE id=%s", (state, note, event_id))
    conn.commit()


def process_pending(conn, classifier: Classifier, limit: int = 50) -> dict:
    stats = {"claimed": 0, "entries": 0, "failed": 0}
    for ev in _claim(conn, limit):
        stats["claimed"] += 1
        try:
            stats["entries"] += process_event(conn, ev, classifier)
        except Exception as exc:  # one bad event must not stop the batch
            conn.rollback()
            log.exception("event %s failed", ev["id"])
            stats["failed"] += 1
            retry = ev["attempts"] < config.MAX_ATTEMPTS
            _finish(conn, ev["id"], "PENDING" if retry else "FAILED", str(exc)[:500])
    return stats
