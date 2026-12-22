"""Fixed synthetic receipts. No client-provided recipients, content or credentials."""
from contextlib import contextmanager
from datetime import datetime, timezone
from email.message import EmailMessage
import os, re, smtplib, sqlite3, ssl, time, uuid
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, StrictBool
from pathlib import Path

# Eligible fixtures only. A corrected CG-105 must have the original approved amount.
AMOUNTS={"CG-103":2400,"CG-105":19200}
class Approval(BaseModel):
    model_config=ConfigDict(extra="forbid",strict=True)
    approved:StrictBool
    amount_fils:int

def config():
    return [os.getenv(k,"").strip() for k in
        ("MAIL_MODE","MAIL_TO","MAIL_FROM","SMTP_HOST","SMTP_USER","SMTP_PASSWORD")]+[_mail_db_url()]
def _mail_db_url():
    """MAIL_DATABASE_URL, or the app's DATABASE_URL (Supabase) so one variable is enough."""
    own=os.getenv("MAIL_DATABASE_URL","").strip()
    if own:return own
    from . import db
    return db.DATABASE_URL if db.IS_PG else ""
def settings():
    mode,to,sender,host,user,password,url=config()
    valid=lambda x:re.fullmatch(r"[A-Za-z0-9_.+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}",x)
    enabled=bool(valid(to) and valid(sender) and (
        (mode=="sandbox" and to.endswith(".test") and not os.getenv("VERCEL")) or
        (mode=="smtp" and host and user and password and os.getenv("PHARMAGUARD_PASSWORD"))))
    if os.getenv("VERCEL") and not url:enabled=False
    return {"enabled":enabled,"sandbox":mode=="sandbox","recipient":to[0]+"***@"+to.split("@")[1][0]+"***."+to.split(".")[-1] if valid(to) else "—"}

@contextmanager
def transaction(directory):
    url=config()[-1]
    if url:
        import psycopg
        db=psycopg.connect(url,connect_timeout=5,prepare_threshold=None)  # Supabase transaction pooler
    else:
        if os.getenv("VERCEL"):raise RuntimeError("Shared storage required")
        db=sqlite3.connect(Path(directory)/"claim-mail.sqlite", timeout=8)
    try:
        if url:db.execute("SELECT pg_advisory_xact_lock(815421)")
        else:db.execute("BEGIN IMMEDIATE")
        if not (url and os.getenv("PHARMAGUARD_DB_PASSWORD") and not os.getenv("MAIL_DATABASE_URL")):
            db.execute("""CREATE TABLE IF NOT EXISTS claim_mail (
              event_id TEXT PRIMARY KEY, ref TEXT NOT NULL, stamp BIGINT NOT NULL,
              recipient TEXT NOT NULL, status TEXT NOT NULL, channel TEXT NOT NULL)""")
            db.execute("""CREATE UNIQUE INDEX IF NOT EXISTS claim_once ON claim_mail(ref,channel)
             WHERE status IN ('pending','accepted','unknown')""")
            if url:db.execute("ALTER TABLE claim_mail ENABLE ROW LEVEL SECURITY")
        def query(sql,args=()):
            return db.execute(sql.replace("?","%s") if url else sql,args)
        yield query
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:db.close()

def deliver(ref):
    mode,to,sender,host,user,password,_=config()
    msg=EmailMessage()
    msg["To"],msg["From"],msg["Subject"]=to,sender,ref
    msg.set_content(f"{ref} | {AMOUNTS[ref]/1000:.2f} JOD")
    client=None
    sending=False
    try:
        if mode=="sandbox":
            client=smtplib.SMTP("127.0.0.1",int(os.getenv("SMTP_PORT") or "1025"),timeout=8)
        elif mode=="smtp":
            client=smtplib.SMTP_SSL(host,int(os.getenv("SMTP_PORT") or "465"),timeout=8,context=ssl.create_default_context())
            client.login(user,password)
        else:return "disabled"
        sending=True
        refused=client.send_message(msg)
        return "refused" if refused else "accepted"
    except smtplib.SMTPAuthenticationError:return "auth_error"
    except (smtplib.SMTPRecipientsRefused,smtplib.SMTPSenderRefused,smtplib.SMTPDataError):return "refused"
    except Exception:return "unknown" if sending else "connection_error"
    finally:
        if client:client.close()

def event(stamp,recipient,status):
    return dict(time=datetime.fromtimestamp(stamp/1000,timezone.utc).isoformat(),recipient=recipient,status=status)

def dispatch(directory,ref,payload):
    if ref not in AMOUNTS or payload.amount_fils!=AMOUNTS[ref] or payload.approved is not True:
        raise HTTPException(403,"approval_required")
    cfg=settings()
    if not cfg["enabled"]:raise HTTPException(503,"mail_disabled")
    channel=config()[0]
    key=uuid.uuid4().hex
    with transaction(directory) as q:
        now=int(time.time()*1000)
        count=q("SELECT count(*) FROM claim_mail WHERE stamp>? AND channel=?",(now-60000,channel)).fetchone()[0]
        existing=q("SELECT status FROM claim_mail WHERE ref=? AND channel=? AND status IN ('pending','accepted','unknown')",(ref,channel)).fetchone()
        if count>=3:return event(now,cfg["recipient"],"limited")
        status="duplicate" if existing else "pending"
        q("INSERT INTO claim_mail VALUES(?,?,?,?,?,?)",(key,ref,now,cfg["recipient"],status,channel))
    if existing:return event(now,cfg["recipient"],status)
    status=deliver(ref)
    now=int(time.time()*1000)
    with transaction(directory) as q:
        q("UPDATE claim_mail SET status=?, stamp=? WHERE event_id=?",(status,now,key))
    return event(now,cfg["recipient"],status)

def history(directory,ref):
    if not settings()["enabled"] or ref not in AMOUNTS:return []
    with transaction(directory) as q:
        return [event(*r) for r in q("SELECT stamp,recipient,status FROM claim_mail WHERE ref=? AND channel=? ORDER BY stamp DESC LIMIT 10",(ref,config()[0])).fetchall()]
