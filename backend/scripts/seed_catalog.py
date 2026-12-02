"""Load the knowledge catalog (roles + task_definitions) from CSV. Idempotent (upsert by code).

O*NET gives you the *task list* per occupation (Task Statements file, by O*NET-SOC code)
and importance ratings. It does NOT give complexity weights or standard minutes —
those columns are your own calibration (Mercer-style job grading), which is the IP.

Usage: python -m scripts.seed_catalog [catalog_dir]
"""
import csv
import json
import sys
from pathlib import Path

from psycopg.types.json import Jsonb

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import connect  # noqa: E402


def main(catalog_dir: Path):
    with connect() as conn, conn.cursor() as cur:
        for r in csv.DictReader(open(catalog_dir / "roles.csv", encoding="utf-8")):
            cur.execute(
                """INSERT INTO roles (code, name, category, onet_soc_code, base_hourly_cost_benchmark)
                   VALUES (%(code)s, %(name)s, %(category)s, %(onet_soc_code)s, %(base_hourly_cost_benchmark)s)
                   ON CONFLICT (code) DO UPDATE SET name=EXCLUDED.name, category=EXCLUDED.category,
                     onet_soc_code=EXCLUDED.onet_soc_code,
                     base_hourly_cost_benchmark=EXCLUDED.base_hourly_cost_benchmark""",
                r,
            )
        n = 0
        for r in csv.DictReader(open(catalog_dir / "task_definitions.csv", encoding="utf-8")):
            w = float(r["complexity_weight"])
            if not 1.0 <= w <= 5.0:
                raise ValueError(f"{r['code']}: complexity_weight {w} outside 1.0–5.0")
            cur.execute(
                """INSERT INTO task_definitions (code, role_id, onet_task_id, title, description, signals,
                       complexity_weight, standard_minutes, volume_unit, layer)
                   VALUES (%s, (SELECT id FROM roles WHERE code=%s), nullif(%s,''), %s, %s, %s, %s, %s, %s, %s)
                   ON CONFLICT (code) DO UPDATE SET role_id=EXCLUDED.role_id, onet_task_id=EXCLUDED.onet_task_id,
                       title=EXCLUDED.title, description=EXCLUDED.description, signals=EXCLUDED.signals,
                       complexity_weight=EXCLUDED.complexity_weight, standard_minutes=EXCLUDED.standard_minutes,
                       volume_unit=EXCLUDED.volume_unit, layer=EXCLUDED.layer""",
                (r["code"], r["role_code"], r["onet_task_id"], r["title"], r["description"],
                 Jsonb(json.loads(r["signals"])), w, float(r["standard_minutes"]), r["volume_unit"], r["layer"]),
            )
            n += 1
        conn.commit()
    print(f"catalog loaded: {n} task definitions")


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "catalog")
