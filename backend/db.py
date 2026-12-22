"""Database adapter: local SQLite by default, Postgres/Supabase when DATABASE_URL is set.

Both services keep separate table sets (core: runs/events/imports/settings, tools:
products/batches/sales/suppliers/offers/orders), so one Postgres database can hold both.
SQL is written with `?` placeholders; the adapter converts them for Postgres."""
import logging, os, re, sqlite3
from urllib.parse import urlsplit
from contextlib import contextmanager
from pathlib import Path

log = logging.getLogger("pharmaguard.db")
if not log.handlers:
    _h = logging.StreamHandler(); _h.setFormatter(logging.Formatter("[db] %(levelname)s %(message)s"))
    log.addHandler(_h); log.setLevel(logging.INFO)

DATABASE_URL = next((os.environ[k].strip().strip("\"'").strip() for k in
                     ("DATABASE_URL","SUPABASE_DB_URL","POSTGRES_URL") if os.getenv(k,"").strip()),"")
DATABASE_URL = DATABASE_URL.replace("postgresql+psycopg://","postgresql://",1)
if DATABASE_URL.startswith("DATABASE_URL="):
    DATABASE_URL=DATABASE_URL.split("=",1)[1].strip().strip("\"'")
def runtime_url(url, secret, project):
    """Use only a verified Supabase pooler host, never forward the separate password to an arbitrary DSN."""
    from urllib.parse import quote
    # Legacy URIs may contain unescaped brackets in the old password.
    # Discard the entire credential section before parsing the host.
    host=urlsplit("//"+url.rsplit("@",1)[-1]).hostname or ""
    if not re.fullmatch(r"aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com",host):
        raise ValueError("Expected a Supabase pooler host")
    if not re.fullmatch("[a-z]{20}",project):
        raise ValueError("Invalid Supabase project")
    return f"postgresql://pharmaguard_runtime.{project}:{quote(secret,safe='')}@{host}:6543/postgres?sslmode=require"

RUNTIME=bool(os.getenv("PHARMAGUARD_DB_PASSWORD"))
if RUNTIME:
    try:
        DATABASE_URL=runtime_url(DATABASE_URL,os.environ["PHARMAGUARD_DB_PASSWORD"],os.getenv("PHARMAGUARD_PROJECT") or "mgkxgtenepoeqheatxhz")
    except ValueError:
        log.error("Invalid pooler host or project reference")
        DATABASE_URL="invalid"
        RUNTIME=False
DB_ERROR=None
IS_PG = DATABASE_URL.startswith(("postgres://", "postgresql://"))


def _host(url):
    try:return urlsplit(url).hostname or "unknown"
    except ValueError:return "invalid"


if DATABASE_URL and not IS_PG:
    DB_ERROR="invalid_url"
    log.error("DATABASE_URL is set but is not a postgres:// or postgresql:// URI; using local SQLite instead.")
elif not IS_PG:
    if os.environ.get("VERCEL"):
        log.warning("DATABASE_URL is not set: using temporary SQLite in /tmp. Data is lost on cold starts. "
                    "Set DATABASE_URL to the Supabase transaction pooler URI (port 6543) for persistent storage.")
    else:
        log.info("DATABASE_URL not set: using local SQLite files in the data folder.")
else:
    if _host(DATABASE_URL).endswith((".supabase.co",".supabase.com")) and "sslmode=" not in DATABASE_URL:
        DATABASE_URL += ("&" if "?" in DATABASE_URL else "?") + "sslmode=require"
    if re.search(r"@db\.[a-z0-9]+\.supabase\.co", DATABASE_URL):
        log.warning("DATABASE_URL uses Supabase's direct host (IPv6 only). Serverless hosts such as Vercel "
                    "usually cannot reach it: use the Transaction pooler URI (*.pooler.supabase.com:6543).")
    log.info("Using Postgres at %s", _host(DATABASE_URL))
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
        if RUNTIME: return  # schema is migrated by the owner before deployment
        for stmt in [s.strip() for s in pg_sql.split(";") if s.strip()]:
            self.raw.execute(stmt)

    def lock(self, table):
        """Serialize writers for a critical section (order creation)."""
        if self.pg:
            if not re.fullmatch(r"[a-z_]+", table):
                raise ValueError("bad table")
            if RUNTIME:
                self.raw.execute("SELECT pg_advisory_xact_lock(7438122)")
                return
            self.raw.execute(f"LOCK TABLE {table} IN SHARE ROW EXCLUSIVE MODE")
        else:
            self.raw.execute("BEGIN IMMEDIATE")


def _get_pool():
    global _pool
    if _pool is None:
        from psycopg_pool import ConnectionPool
        # prepare_threshold=None keeps Supabase's transaction pooler (port 6543) happy.
        pool = ConnectionPool(
            DATABASE_URL, min_size=1, max_size=int(os.environ.get("DB_POOL_MAX", "5")),
            kwargs={"prepare_threshold": None, "connect_timeout": 7, "application_name":"PharmaGuard"},
            check=ConnectionPool.check_connection,  # drop connections closed by Supabase while idle
            max_idle=300, timeout=15, open=True)
        try:
            pool.wait(timeout=15)
        except Exception as e:
            pool.close()
            log.error("Cannot connect to Postgres at %s (%s). Check the password, the project ref in the "
                      "user name (postgres.<ref>) and that you used the pooler URI.", _host(DATABASE_URL), type(e).__name__)
            raise RuntimeError(f"Database unreachable at {_host(DATABASE_URL)}") from None
        _pool = pool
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
        return {"engine":"postgres","supabase":_host(DATABASE_URL).endswith((".supabase.co",".supabase.com"))}
    return {"engine":"sqlite","error":DB_ERROR}
