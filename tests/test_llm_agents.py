"""Exercise the real LLM tool loop against a scripted OpenAI-compatible mock (no key, no cost).
Checks: tool calls with arguments execute, invalid calls are rejected and reported back,
the validator restores omitted risks, and the procurement draft respects the budget."""
import json, os, subprocess, sys, tempfile, threading, time, unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import httpx

ROOT = Path(__file__).resolve().parents[1]
TOOL_PORT, LLM_PORT = 18201, 18202


def call(name, args, i=0):
    return {"id": f"c{i}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}


def script(body):
    msgs = body["messages"]
    names = {t["function"]["name"] for t in body.get("tools", [])}
    turn = sum(m["role"] == "assistant" for m in msgs)
    last = json.loads(msgs[-1]["content"]) if msgs[-1]["role"] == "tool" else {}
    if not names:  # planner
        return {"role": "assistant", "content": '{"focus": "stock"}'}
    if "read_inventory" in names:
        if turn == 0:
            return {"role": "assistant", "content": None, "tool_calls": [call("read_inventory", {})]}
        if turn == 1:
            skus = [p["sku"] for p in last["risky_products"]]
            # first submission invents a SKU -> must be rejected
            return {"role": "assistant", "content": None, "tool_calls": [call("submit_findings", {"summary": "x", "products": [{"sku": "FAKE-1", "priority": "high", "note": "n"}]})]}
        inv = next(json.loads(m["content"]) for m in msgs if m["role"] == "tool")
        skus = [p["sku"] for p in inv["risky_products"]]
        # submit all but one, to check the validator adds it back
        return {"role": "assistant", "content": None, "tool_calls": [call("submit_findings", {"summary": "Mock inventory summary", "products": [{"sku": s, "priority": "high", "note": "mock note"} for s in skus[1:]]})]}
    if "add_lines" in names:
        if turn == 0:
            return {"role": "assistant", "content": None, "tool_calls": [call("get_offers", {}), call("suggest_plan", {}, 1)]}
        if turn == 1:
            lines = last["suggested_lines"]
            batch = [{"offer_id": l["offer_id"], "quantity": l["quantity"], "reason": "mock adopt"} for l in lines]
            batch.append({"offer_id": lines[0]["offer_id"], "quantity": 100000, "reason": "too big"})
            # add lines and submit in the same turn (one round-trip)
            return {"role": "assistant", "content": None, "tool_calls": [call("add_lines", {"lines": batch}), call("submit_plan", {"summary": "Mock procurement summary"}, 1)]}
    raise AssertionError("unexpected request")


class Mock(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        out = json.dumps({"choices": [{"message": script(body)}]}).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(out)

    def log_message(self, *a):
        pass


class LLMAgents(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        env = {**os.environ, "PHARMAGUARD_DATA_DIR": cls.temp.name, "PHARMAGUARD_TOOL_KEY": "t", "PHARMAGUARD_MODE": "demo", "DATABASE_URL": ""}
        cls.proc = subprocess.Popen([sys.executable, "-m", "uvicorn", "backend.tool_service:app", "--port", str(TOOL_PORT)], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        cls.server = HTTPServer(("127.0.0.1", LLM_PORT), Mock)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        for _ in range(80):
            try:
                if httpx.get(f"http://127.0.0.1:{TOOL_PORT}/health", trust_env=False).status_code == 200: break
            except httpx.HTTPError: time.sleep(.15)
        os.environ.update(PHARMAGUARD_TOOL_URL=f"http://127.0.0.1:{TOOL_PORT}", PHARMAGUARD_TOOL_KEY="t", LLM_BASE_URL=f"http://127.0.0.1:{LLM_PORT}/v1", LLM_MODEL="mock-model", LLM_API_KEY="", LLM_STRICT="1")
        sys.path.insert(0, str(ROOT))

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown(); cls.proc.terminate(); cls.proc.wait(timeout=5); cls.temp.cleanup()

    def test_fallback_when_llm_down(self):
        import importlib, backend.agents as agents
        os.environ.update(LLM_BASE_URL="http://127.0.0.1:1/v1", LLM_STRICT="0", LLM_TIMEOUT="2")
        try:
            importlib.reload(agents)
            r = agents.run_agents("Prioritize stockouts", "stock", 14, 60, 200, lambda *e: None)
            self.assertTrue(r["run_stats"]["fallback"]); self.assertGreater(len(r["lines"]), 0)
            self.assertEqual(r["run_stats"]["modes"]["inventory"], "fallback")
        finally:
            os.environ.update(LLM_BASE_URL=f"http://127.0.0.1:{LLM_PORT}/v1", LLM_STRICT="1", LLM_TIMEOUT="60")

    def test_agent_loop(self):
        import importlib, backend.agents as agents
        importlib.reload(agents)
        events = []
        r = agents.run_agents("Prioritize stockouts", "auto", 14, 60, 200, lambda *e: events.append(e))
        self.assertTrue(r["plan"]["llm"]); self.assertEqual(r["plan"]["focus"], "stock")
        self.assertTrue(r["plan"]["inventory_tool_calling"]); self.assertTrue(r["plan"]["procurement_tool_calling"])
        self.assertEqual(r["inventory_summary"], "Mock inventory summary")
        self.assertTrue(any("Added by validator" in p["agent_note"] for p in r["findings"]))
        self.assertTrue(any(e[1] == "Tool · submit_findings" and e[2] == "error" for e in events))
        self.assertTrue(any(e[1] == "Line rejected" for e in events))
        stats = r["run_stats"]
        self.assertTrue(stats["llm_used"]); self.assertFalse(stats["fallback"])
        self.assertEqual(stats["modes"], {"planner": "llm", "inventory": "llm", "procurement": "llm"})
        self.assertEqual(stats["llm_calls"], 6)  # planner 1 + inventory 3 + procurement 2
        self.assertEqual(len(stats["rejected"]), 2)  # fake SKU + oversized line
        self.assertGreater(len(r["lines"]), 0); self.assertLessEqual(r["total"], 200)
        self.assertTrue(all(l["reason"] == "mock adopt" for l in r["lines"]))


if __name__ == "__main__":
    unittest.main(verbosity=2)
