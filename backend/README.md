# Value Tracking Backend (MVP)

Event-driven backend: sirovi događaji (mail, kalendar, ERP log, task tool) → AI klasifikator (katalog rola i težina) → mjerljiva vrijednost (`value_entries`) → izvještaji.

```
POST /api/events/ingest ──► raw_events (anonimizirano, bez tijela maila)
                                │  state = PENDING
POST /api/pipeline/run  ──► classifier/pipeline.py
                                1. entity matching  (deterministički, već na ulazu: domena > OIB/ključna riječ)
                                2. task mapping     (Claude, JSON schema s enumom SAMO zadataka rola tog radnika)
                                3. scoring          (weight × volume, minute × trošak sata)
                                4. loops.py         (WAITING_FOR_US / WAITING_FOR_CLIENT / DELIVERED)
                                ▼
                            value_entries, work_loops
GET  /api/reports/client-profitability | daily-summary | loops
PATCH /api/value-entries/{id}   (APPROVED / DISPUTED / REJECTED)
```

## Pokretanje

```bash
pip install -r requirements.txt
export DATABASE_URL=postgresql://postgres@localhost:5432/valuedb
psql "$DATABASE_URL" -f db/schema.sql
python -m scripts.seed_catalog                       # catalog/*.csv -> roles, task_definitions
python -m scripts.simulate_day --seed-tenant --out events.json   # demo firma + 50 događaja
uvicorn app.main:app --reload
curl -X POST localhost:8000/api/events/ingest -H 'content-type: application/json' -d @events.json
curl -X POST localhost:8000/api/pipeline/run         # treba ANTHROPIC_API_KEY
# bez ključa: CLASSIFIER=keyword uvicorn app.main:app   (baseline po `signals`)
curl "localhost:8000/api/reports/client-profitability?org_id=00000000-0000-0000-0000-000000000001&month=2026-12-01"
pytest -q                                            # DB testovi traže DATABASE_URL na praznoj bazi (brišu shemu!)
```

## Ključne odluke (i odstupanja od početnog plana)

| Odluka | Zašto |
|---|---|
| Klijenta prepoznaje **kod**, ne LLM | Domena/OIB je deterministička informacija; LLM bi mogao halucinirati klijenta i pogrešno "naplatiti" rad. |
| `task_code` je **enum** izgrađen po događaju iz rola korisnika | Model fizički ne može vratiti nepostojeći zadatak ni zadatak tuđe role. `UNMAPPED` je uvijek dopušten. |
| Tijelo maila se koristi za matching **u memoriji**, nikad se ne sprema | GDPR: u bazi ostaju domene, maskirani predmet, nazivi privitaka, brojevi. |
| `standard_minutes` u `task_definitions` | Samo `retainer / points` ne govori je li klijent profitabilan. S minutama × `hourly_internal_cost` dobiješ **trošak i maržu**. |
| `weight_snapshot`, `classifier_version`, `confidence`, `raw_event_id` u `value_entries` | Revizija: svaka brojka vodi do izvornog događaja, verzije prompta i težine koja je tada vrijedila. |
| Auto-approve iznad `AUTO_APPROVE_CONFIDENCE` (0.85) | Ostalo ide u `PENDING_APPROVAL`; izvještaji mogu uključiti ili isključiti pending. |
| Volumen ograničen (`MAX_VOLUME_PER_EVENT`) | Zaštita od jednog pogrešnog broja koji napuha cijeli mjesec. |
| Worker: `FOR UPDATE SKIP LOCKED` | Isti `process_pending` može vrtjeti Celery, cron ili više procesa paralelno bez duplikata. |
| Idempotentnost: `UNIQUE(org_id, source, external_id)` | Webhookovi se ponavljaju; isti događaj se ne broji dvaput. |

**O*NET napomena:** O*NET daje popis zadataka po zanimanju (Task Statements, po SOC kodu) i ocjene važnosti — ne daje težine složenosti ni standardne minute. Kolone `complexity_weight` i `standard_minutes` u `catalog/task_definitions.csv` su tvoja kalibracija (trenutno ilustrativne vrijednosti).

## Sljedeći koraci
1. Eval set: 100–200 stvarnih (anonimiziranih) događaja s ručno označenim zadatkom → mjeri točnost Claude vs `KeywordClassifier` i podesi `CLAUDE_EFFORT` / prag.
2. Uvoz O*NET Task Statements za odabrane SOC kodove u `catalog/` (skripta za filtriranje + ručno dodavanje `signals` i težina).
3. Celery/cron oko `process_pending`; Message Batches API za noćnu obradu (50 % jeftinije).
4. Row Level Security po `org_id`, autentikacija.
5. Tek onda Microsoft Graph / Google konektori (pišu u isti `IngestEvent`).
