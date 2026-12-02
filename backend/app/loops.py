"""Module 3 — Expectations vs Delivery: a small state machine per thread.

    client writes            -> WAITING_FOR_US      (our clock runs)
    we ask client for docs   -> WAITING_FOR_CLIENT  (their clock runs)
    we answer / deliver      -> DELIVERED           (loop closed)
    client writes again      -> WAITING_FOR_US      (loop re-opened)

Elapsed time is wall-clock minutes. Business-hours calendars can be added
later in `_minutes` without touching the callers.
"""
from __future__ import annotations

# tasks that mean "the ball is now in the client's court"
HANDOFF_TO_CLIENT_TASKS = {"DOCS_REQUEST"}


def _minutes(a, b) -> float:
    return max(0.0, (b - a).total_seconds() / 60)


def update_loop(conn, ev: dict, client_id: str | None, task_codes: list[str]) -> None:
    if not (ev.get("thread_key") and client_id and ev.get("direction") in ("INBOUND", "OUTBOUND")):
        return
    at = ev["occurred_at"]
    with conn.cursor() as cur:
        cur.execute(
            "SELECT * FROM work_loops WHERE org_id=%s AND thread_key=%s FOR UPDATE",
            (ev["org_id"], ev["thread_key"]),
        )
        loop = cur.fetchone()

        if ev["direction"] == "INBOUND":
            if loop is None:
                cur.execute(
                    """INSERT INTO work_loops (org_id, thread_key, client_id, owner_user_id, state,
                                               opened_at, state_since)
                       VALUES (%s,%s,%s,%s,'WAITING_FOR_US',%s,%s)""",
                    (ev["org_id"], ev["thread_key"], client_id, ev["user_id"], at, at),
                )
            elif at >= loop["state_since"] and loop["state"] != "WAITING_FOR_US":
                client_extra = _minutes(loop["state_since"], at) if loop["state"] == "WAITING_FOR_CLIENT" else 0
                reopened = loop["state"] in ("DELIVERED", "CANCELLED")
                cur.execute(
                    """UPDATE work_loops SET state='WAITING_FOR_US', state_since=%s,
                              client_minutes = client_minutes + %s,
                              opened_at = CASE WHEN %s THEN %s ELSE opened_at END,
                              closed_at = NULL
                       WHERE id=%s""",
                    (at, client_extra, reopened, at, loop["id"]),
                )
            return

        # OUTBOUND
        if loop is None or at < loop["state_since"] or loop["state"] != "WAITING_FOR_US":
            return  # proactive mail with no open request: nothing to close
        new_state = "WAITING_FOR_CLIENT" if HANDOFF_TO_CLIENT_TASKS & set(task_codes) else "DELIVERED"
        cur.execute(
            """UPDATE work_loops SET state=%s, state_since=%s, our_minutes = our_minutes + %s,
                      owner_user_id=%s, closed_at = CASE WHEN %s='DELIVERED' THEN %s ELSE NULL END
               WHERE id=%s""",
            (new_state, at, _minutes(loop["state_since"], at), ev["user_id"], new_state, at, loop["id"]),
        )
