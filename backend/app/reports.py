"""Module 4 — Analytics. Plain SQL; every number is traceable to value_entries rows."""
from __future__ import annotations

from datetime import date

STATUSES_COUNTED = {
    True: ("APPROVED", "PENDING_APPROVAL"),   # include_pending
    False: ("APPROVED",),
}


def client_profitability(conn, org_id, month: date, include_pending: bool = True) -> list[dict]:
    """Per client for one month.

    revenue_per_point  = retainer / points            (what the plan called "profitability")
    scope_utilization  = points / expected_scope_points  (>1.0 = client consumes more than paid for)
    estimated_cost     = Σ estimated_minutes/60 × hourly_internal_cost of the person who did it
    margin             = retainer − estimated_cost
    """
    sql = """
    WITH m AS (SELECT date_trunc('month', %(month)s::date) AS start,
                      date_trunc('month', %(month)s::date) + interval '1 month' AS stop),
    work AS (
        SELECT ve.client_id,
               sum(ve.calculated_points)                                    AS points,
               sum(ve.estimated_minutes)                                    AS minutes,
               sum(ve.estimated_minutes / 60.0 * u.hourly_internal_cost)    AS cost,
               count(*) FILTER (WHERE ve.status = 'PENDING_APPROVAL')        AS pending_entries
        FROM value_entries ve JOIN users u ON u.id = ve.user_id, m
        WHERE ve.org_id = %(org)s AND ve.client_id IS NOT NULL
          AND ve.status = ANY(%(statuses)s::value_status[])
          AND ve.occurred_at >= m.start AND ve.occurred_at < m.stop
        GROUP BY ve.client_id)
    SELECT c.id AS client_id, c.name, c.monthly_retainer_value AS retainer,
           c.expected_scope_points,
           coalesce(w.points, 0)  AS points,
           round(coalesce(w.minutes, 0) / 60.0, 2) AS estimated_hours,
           round(coalesce(w.cost, 0), 2) AS estimated_cost,
           round(c.monthly_retainer_value - coalesce(w.cost, 0), 2) AS margin,
           round(c.monthly_retainer_value / nullif(w.points, 0), 2) AS revenue_per_point,
           round(coalesce(w.points, 0) / nullif(c.expected_scope_points, 0), 2) AS scope_utilization,
           coalesce(w.pending_entries, 0) AS pending_entries
    FROM clients c LEFT JOIN work w ON w.client_id = c.id
    WHERE c.org_id = %(org)s AND c.is_active
    ORDER BY margin ASC"""
    with conn.cursor() as cur:
        cur.execute(sql, {"org": org_id, "month": month, "statuses": list(STATUSES_COUNTED[include_pending])})
        return cur.fetchall()


def daily_summary(conn, org_id, user_id, day: date) -> dict:
    with conn.cursor() as cur:
        cur.execute(
            """SELECT t.code, t.title, t.layer, c.name AS client, ve.status,
                      sum(ve.volume) AS volume, sum(ve.calculated_points) AS points,
                      sum(ve.estimated_minutes) AS minutes
               FROM value_entries ve
               JOIN task_definitions t ON t.id = ve.task_definition_id
               LEFT JOIN clients c ON c.id = ve.client_id
               WHERE ve.org_id=%s AND ve.user_id=%s AND ve.occurred_at::date = %s
                 AND ve.status <> 'REJECTED'
               GROUP BY 1,2,3,4,5 ORDER BY points DESC""",
            (org_id, user_id, day),
        )
        rows = cur.fetchall()
        cur.execute(
            """SELECT count(*) AS n FROM raw_events
               WHERE org_id=%s AND user_id=%s AND occurred_at::date=%s
                 AND state='DONE' AND last_error='no task mapped'""",
            (org_id, user_id, day),
        )
        unmapped = cur.fetchone()["n"]
    total_min = sum(float(r["minutes"]) for r in rows)
    by_layer: dict[str, float] = {}
    for r in rows:
        by_layer[r["layer"]] = by_layer.get(r["layer"], 0) + float(r["points"])
    return {
        "day": day.isoformat(),
        "total_points": round(sum(float(r["points"]) for r in rows), 2),
        "estimated_hours": round(total_min / 60, 2),
        "points_by_layer": by_layer,
        "unmapped_events": unmapped,
        "items": rows,
    }


def loop_sla(conn, org_id) -> dict:
    with conn.cursor() as cur:
        cur.execute(
            """SELECT c.name AS client,
                      count(*) FILTER (WHERE l.state='DELIVERED')                     AS closed,
                      count(*) FILTER (WHERE l.state='WAITING_FOR_US')                AS open_on_us,
                      count(*) FILTER (WHERE l.state='WAITING_FOR_CLIENT')            AS open_on_client,
                      round(avg(l.our_minutes) FILTER (WHERE l.state='DELIVERED')/60.0, 2)    AS avg_our_hours,
                      round(avg(l.client_minutes) FILTER (WHERE l.state='DELIVERED')/60.0, 2) AS avg_client_hours,
                      round(max(extract(epoch FROM now()-l.state_since)/3600.0)
                            FILTER (WHERE l.state='WAITING_FOR_US'), 1)               AS oldest_open_on_us_hours
               FROM work_loops l LEFT JOIN clients c ON c.id = l.client_id
               WHERE l.org_id=%s GROUP BY c.name ORDER BY open_on_us DESC""",
            (org_id,),
        )
        return {"by_client": cur.fetchall()}
