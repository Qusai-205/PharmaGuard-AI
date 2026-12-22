"""Loopback-only test inbox. Never forwards a message."""
import os
from aiosmtpd.controller import Controller

class Inbox:
    def __init__(self):self.messages=[]
    async def handle_DATA(self,server,session,envelope):
        if envelope.rcpt_tos!=[os.environ["MAIL_TO"]] or not envelope.rcpt_tos[0].endswith(".test"):
            return "550 Test address required"
        self.messages.append(envelope.content)
        self.messages=self.messages[-10:]
        print("Sandbox SMTP accepted message",flush=True)
        return "250 OK"
if __name__=="__main__":
    import asyncio
    server=Controller(Inbox(),hostname="127.0.0.1",port=int(os.getenv("SMTP_PORT") or "1025"))
    server.start()
    try:asyncio.run(asyncio.Event().wait())
    finally:server.stop()
