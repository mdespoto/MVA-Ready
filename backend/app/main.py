from __future__ import annotations

import os
from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException
from pydantic import BaseModel

from . import reports
from .classifier.llm import ClaudeClassifier, KeywordClassifier
from .classifier.pipeline import process_pending
from .db import connect
from .ingest import IngestEvent, ingest

app = FastAPI(title="Value Tracking Backend", version="0.1.0")


def get_conn():
    with connect() as conn:
        yield conn


def get_classifier():
    # CLASSIFIER=keyword lets you develop without an API key
    if os.environ.get("CLASSIFIER", "claude") == "keyword":
        return KeywordClassifier()
    return ClaudeClassifier()


@app.post("/api/events/ingest")
def ingest_events(events: list[IngestEvent], conn=Depends(get_conn)):
    try:
        return ingest(conn, events)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post("/api/pipeline/run")
def run_pipeline(limit: int = 50, conn=Depends(get_conn), classifier=Depends(get_classifier)):
    """Synchronous for the MVP; in production a Celery beat / cron calls process_pending."""
    return process_pending(conn, classifier, limit)


class StatusChange(BaseModel):
    status: Literal["APPROVED", "DISPUTED", "REJECTED"]


@app.patch("/api/value-entries/{entry_id}")
def set_status(entry_id: UUID, body: StatusChange, conn=Depends(get_conn)):
    with conn.cursor() as cur:
        cur.execute("UPDATE value_entries SET status=%s WHERE id=%s RETURNING id, status", (body.status, entry_id))
        row = cur.fetchone()
    conn.commit()
    if not row:
        raise HTTPException(404)
    return row


@app.get("/api/reports/client-profitability")
def client_profitability(org_id: UUID, month: date, include_pending: bool = True, conn=Depends(get_conn)):
    return reports.client_profitability(conn, org_id, month, include_pending)


@app.get("/api/reports/daily-summary")
def daily_summary(org_id: UUID, user_id: UUID, day: date, conn=Depends(get_conn)):
    return reports.daily_summary(conn, org_id, user_id, day)


@app.get("/api/reports/loops")
def loops(org_id: UUID, conn=Depends(get_conn)):
    return reports.loop_sla(conn, org_id)
