"""Database adapter: local SQLite by default, Postgres/Supabase when DATABASE_URL is set.

Both services keep separate table sets (core: runs/events/imports/settings, tools:
products/batches/sales/suppliers/offers/orders), so one Postgres database can hold both.
SQL is written with `?` placeholders; the adapter converts them for Postgres."""
import os, re, sqlite3
from contextlib import contextmanager
from pathlib import Path

DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
IS_PG = DATABASE_URL.startswith(("postgres://", "postgresql://"))
if IS_PG and "supabase." in DATABASE_URL and "sslmode=" not in DATABASE_URL:
    DATABASE_URL += ("&" if "?" in DATABASE_URL else "?") + "sslmode=require"
_pool = None


class Row(dict):
    """dict row that also supports positional access, like sqlite3.Row."""
    def __getitem__(self, key):
        if isinstance(key, int):
            return list(self.values())[key]
        return super().__getitem__(key)


def _row_factory(cursor):
    names = [d.name for d in cursor.description] if cursor.description else []
    return lambda values: Row(zip(names, values))


class Conn:
    """Thin wrapper giving SQLite and Postgres the same execute/executemany API."""
    def __init__(self, raw, pg):
        self.raw, self.pg = raw, pg

    @staticmethod
    def _sql(sql):
        # psycopg uses %s placeholders; literal % must be doubled.
        return sql.replace("%", "%%").replace("?", "%s")

    def execute(self, sql, params=()):
        if not self.pg:
            return self.raw.execute(sql, params)
        cur = self.raw.cursor(row_factory=_row_factory)
        cur.execute(self._sql(sql), tuple(params))
        return cur

    def executemany(self, sql, seq):
        if not self.pg:
            return self.raw.executemany(sql, seq)
        cur = self.raw.cursor()
        cur.executemany(self._sql(sql), [tuple(x) for x in seq])
        return cur

    def script(self, sqlite_sql, pg_sql):
        if not self.pg:
            self.raw.executescript(sqlite_sql)
            return
        # Advisory lock: both services may create tables at the same time on one database.
        self.raw.execute("SELECT pg_advisory_xact_lock(7438121)")
        for stmt in [s.strip() for s in pg_sql.split(";") if s.strip()]:
            self.raw.execute(stmt)

    def lock(self, table):
        """Serialize writers for a critical section (order creation)."""
        if self.pg:
            if not re.fullmatch(r"[a-z_]+", table):
                raise ValueError("bad table")
            self.raw.execute(f"LOCK TABLE {table} IN SHARE ROW EXCLUSIVE MODE")
        else:
            self.raw.execute("BEGIN IMMEDIATE")


def _get_pool():
    global _pool
    if _pool is None:
        from psycopg_pool import ConnectionPool
        # prepare_threshold=None keeps Supabase's transaction pooler (port 6543) happy.
        _pool = ConnectionPool(
            DATABASE_URL, min_size=1, max_size=int(os.environ.get("DB_POOL_MAX", "5")),
            kwargs={"prepare_threshold": None, "connect_timeout": 10},
            check=ConnectionPool.check_connection,  # drop connections closed by Supabase while idle
            max_idle=300, timeout=15, open=True)
    return _pool


@contextmanager
def connect(sqlite_path: Path, foreign_keys=False):
    if IS_PG:
        with _get_pool().connection() as raw:
            c = Conn(raw, True)
            try:
                yield c
                raw.commit()
            except Exception:
                raw.rollback()
                raise
        return
    raw = sqlite3.connect(sqlite_path, timeout=10)
    raw.row_factory = sqlite3.Row
    if foreign_keys:
        raw.execute("PRAGMA foreign_keys=ON")
    c = Conn(raw, False)
    try:
        yield c
        raw.commit()
    except Exception:
        raw.rollback()
        raise
    finally:
        raw.close()


def describe():
    if IS_PG:
        host = re.sub(r"^.*@", "", DATABASE_URL).split("/")[0].split("?")[0]
        return {"engine": "postgres", "host": host}
    return {"engine": "sqlite", "host": "local file"}
