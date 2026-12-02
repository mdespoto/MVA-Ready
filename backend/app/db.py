from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row

from . import config


@contextmanager
def connect(url: str | None = None):
    conn = psycopg.connect(url or config.DATABASE_URL, row_factory=dict_row)
    try:
        yield conn
    finally:
        conn.close()
