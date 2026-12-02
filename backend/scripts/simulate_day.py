"""Create a demo tenant and generate one simulated working day of events (~50).

Usage:
  python -m scripts.simulate_day --seed-tenant            # create demo org/users/clients
  python -m scripts.simulate_day --out events.json        # write events (POST to /api/events/ingest)
  python -m scripts.simulate_day --ingest                 # or insert directly into the DB
"""
import argparse
import json
import random
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from psycopg.types.json import Jsonb

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import connect  # noqa: E402
from app.ingest import IngestEvent, ingest  # noqa: E402

ORG_ID = "00000000-0000-0000-0000-000000000001"
DAY = datetime(2026, 12, 1, 8, 0, tzinfo=timezone.utc)

USERS = [  # email, name, hourly cost, [(role_code, %)]
    ("ana@racunovodstvo-demo.hr", "Ana", 14.0, [("OPS_BOOKKEEPER", 80), ("OFFICE_ADMIN", 20)]),
    ("marko@racunovodstvo-demo.hr", "Marko", 15.5, [("PAYROLL_SPECIALIST", 100)]),
    ("ivana@racunovodstvo-demo.hr", "Ivana", 26.0, [("SENIOR_ACCOUNTANT", 100)]),
]
CLIENTS = [  # name, keywords, retainer, expected points
    ("Pekara Klas d.o.o.", ["pekaraklas.hr", "12345678903"], 350, 120),
    ("TechNova d.o.o.", ["technova.io", "98765432106"], 900, 260),
    ("Obrt Marić", ["obrt marić", "11122233344"], 120, 40),
]


def seed_tenant():
    with connect() as conn, conn.cursor() as cur:
        cur.execute(
            """INSERT INTO organizations (id, name, industry, own_domains)
               VALUES (%s, 'Računovodstvo Demo d.o.o.', 'accounting', %s) ON CONFLICT (id) DO NOTHING""",
            (ORG_ID, Jsonb(["racunovodstvo-demo.hr"])),
        )
        for email, name, cost, roles in USERS:
            cur.execute(
                """INSERT INTO users (org_id, email, full_name, hourly_internal_cost) VALUES (%s,%s,%s,%s)
                   ON CONFLICT (org_id, email) DO UPDATE SET hourly_internal_cost=EXCLUDED.hourly_internal_cost
                   RETURNING id""",
                (ORG_ID, email, name, cost),
            )
            uid = cur.fetchone()["id"]
            for code, pct in roles:
                cur.execute(
                    """INSERT INTO user_roles VALUES (%s, (SELECT id FROM roles WHERE code=%s), %s)
                       ON CONFLICT DO NOTHING""",
                    (uid, code, pct),
                )
        for name, kws, retainer, pts in CLIENTS:
            cur.execute("SELECT 1 FROM clients WHERE org_id=%s AND name=%s", (ORG_ID, name))
            if not cur.fetchone():
                cur.execute(
                    """INSERT INTO clients (org_id, name, domain_keywords, monthly_retainer_value,
                                            expected_scope_points) VALUES (%s,%s,%s,%s,%s)""",
                    (ORG_ID, name, Jsonb(kws), retainer, pts),
                )
        conn.commit()
    print("demo tenant ready, org_id =", ORG_ID)


def generate(seed: int = 7) -> list[dict]:
    rnd = random.Random(seed)
    ev, n = [], 0

    def add(minute, **kw):
        nonlocal n
        n += 1
        ev.append({"org_id": ORG_ID, "external_id": f"sim-{n:03d}",
                   "occurred_at": (DAY + timedelta(minutes=minute)).isoformat(), **kw})

    ana, marko, ivana = (u[0] for u in USERS)
    # --- Ana: invoices, statements, VAT, client threads
    for i, (client_dom, cname) in enumerate([("pekaraklas.hr", "Pekara"), ("technova.io", "TechNova")]):
        k = rnd.randint(4, 15)
        add(10 + i * 5, user_email=ana, source="EMAIL", direction="INBOUND", thread_key=f"T-inv-{i}",
            sender=f"racuni@{client_dom}", recipients=[ana], subject=f"Ulazni računi studeni - {cname}",
            body="U prilogu računi za knjiženje. OIB 12345678903, IBAN HR1210010051863000160.",
            attachments=[{"name": f"R1_{j:03d}.pdf"} for j in range(k)])
        add(200 + i * 30, user_email=ana, source="ERP_LOG", subject="Knjiženje URA", item_count=k,
            extra={"erp_action": "post_purchase_invoices", "client_hint": client_dom})
    add(60, user_email=ana, source="ERP_LOG", subject="Uvoz izvoda", item_count=87,
        extra={"erp_action": "import_bank_statement", "format": "MT940", "client_hint": "technova.io"})
    add(300, user_email=ana, source="EMAIL", direction="OUTBOUND", thread_key="T-vat",
        sender=ana, recipients=["direktor@technova.io"], subject="PDV prijava 11/2026 predana",
        attachments=[{"name": "PDV_11_2026.xml"}, {"name": "PDV-S_11_2026.xml"}])
    # a client question that becomes a docs request, then the client answers, then Ana closes it
    add(90, user_email=ana, source="EMAIL", direction="INBOUND", thread_key="T-q1",
        sender="vlasnik@pekaraklas.hr", recipients=[ana], subject="Pitanje oko putnih naloga")
    add(150, user_email=ana, source="EMAIL", direction="OUTBOUND", thread_key="T-q1",
        sender=ana, recipients=["vlasnik@pekaraklas.hr"],
        subject="Re: Pitanje oko putnih naloga - molimo dostavite nedostaje izvješće")
    add(330, user_email=ana, source="EMAIL", direction="INBOUND", thread_key="T-q1",
        sender="vlasnik@pekaraklas.hr", recipients=[ana], subject="Re: Re: Pitanje oko putnih naloga",
        attachments=[{"name": "putni_nalog_11.pdf"}])
    add(380, user_email=ana, source="EMAIL", direction="OUTBOUND", thread_key="T-q1",
        sender=ana, recipients=["vlasnik@pekaraklas.hr"], subject="Re: Pitanje oko putnih naloga - odgovor na upit")
    # still waiting for us at end of day
    add(400, user_email=ana, source="EMAIL", direction="INBOUND", thread_key="T-q2",
        sender="cfo@technova.io", recipients=[ana], subject="Upit: tretman leasinga")
    add(420, user_email=ana, source="EMAIL", direction="INTERNAL", sender=ana,
        recipients=["nabava@uredski-dobavljac.hr"], subject="Narudžba tonera i papira")
    add(430, user_email=ana, source="TASK_TOOL", subject="Printer na 2. katu ne radi - lozinka za wifi",
        extra={"tool": "jira", "status": "Done"})
    # --- Marko: payroll
    for i, (dom, emps) in enumerate([("pekaraklas.hr", 9), ("technova.io", 34)]):
        add(30 + i * 120, user_email=marko, source="ERP_LOG", subject="Obračun plaće 11/2026",
            item_count=emps, extra={"erp_action": "payroll_run", "client_hint": dom})
        add(90 + i * 120, user_email=marko, source="EMAIL", direction="OUTBOUND", sender=marko,
            recipients=[f"hr@{dom}"], subject="JOPPD i platne liste 11/2026",
            attachments=[{"name": "JOPPD_11_2026.xml"}])
    add(260, user_email=marko, source="EMAIL", direction="INBOUND", thread_key="T-hire",
        sender="hr@technova.io", recipients=[marko], subject="Prijava novog radnika od 1.12.")
    add(275, user_email=marko, source="EMAIL", direction="OUTBOUND", thread_key="T-hire",
        sender=marko, recipients=["hr@technova.io"], subject="Re: Prijava novog radnika - M-1P HZMO potvrda")
    # --- Ivana: strategic
    add(60, user_email=ivana, source="CALENDAR", subject="Porezno savjetovanje - optimizacija dobiti",
        recipients=[ivana, "cfo@technova.io"], duration_minutes=90)
    add(240, user_email=ivana, source="TASK_TOOL", subject="Kontrola zatvaranja mjeseca - Pekara Klas",
        extra={"tool": "asana", "status": "completed", "client_hint": "pekaraklas.hr"})
    add(0, user_email=ivana, source="CALENDAR", subject="Tjedni interni sastanak",
        recipients=[ana, marko, ivana], duration_minutes=45)
    # --- noise: newsletters, spam, things that should be UNMAPPED
    for i in range(6):
        add(rnd.randint(0, 480), user_email=rnd.choice([ana, marko, ivana]), source="EMAIL", direction="INBOUND",
            sender=f"news@portal{i}.hr", recipients=[ana], subject=rnd.choice(
                ["Newsletter: novosti", "Webinar poziv", "Vaš paket je na putu", "Akcija -30%"]))
    # pad with more invoice batches / replies to reach ~50
    while len(ev) < 50:
        dom = rnd.choice(["pekaraklas.hr", "technova.io"])
        t = rnd.randint(30, 470)
        if rnd.random() < 0.5:
            add(t, user_email=ana, source="EMAIL", direction="INBOUND", sender=f"racuni@{dom}",
                recipients=[ana], subject="Novi račun dobavljača",
                attachments=[{"name": f"racun_{rnd.randint(100, 999)}.pdf"}])
        else:
            add(t, user_email=ana, source="EMAIL", direction="OUTBOUND", sender=ana,
                recipients=[f"info@{dom}"], subject="Re: upit oko rokova plaćanja - odgovor")
    return ev


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed-tenant", action="store_true")
    ap.add_argument("--out")
    ap.add_argument("--ingest", action="store_true")
    a = ap.parse_args()
    if a.seed_tenant:
        seed_tenant()
    events = generate()
    if a.out:
        Path(a.out).write_text(json.dumps(events, ensure_ascii=False, indent=1))
        print(f"wrote {len(events)} events to {a.out}")
    if a.ingest:
        with connect() as conn:
            print(ingest(conn, [IngestEvent(**e) for e in events]))
