import os,sys,unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from backend import agents

class Config(unittest.TestCase):
    def test_groq(self):
        with patch.dict(os.environ,{"GROQ_API_KEY":' "Bearer example" '},clear=True):
            c=agents.llm_config()
            self.assertEqual(c['key'],'example')
            self.assertEqual(c['base'],'https://api.groq.com/openai/v1')
            self.assertNotIn('example',str(agents.llm_status()))
    def test_groq_pasted_assignment(self):
        with patch.dict(os.environ,{'LLM_API_KEY':'GROQ_API_KEY="gsk_example"'},clear=True):
            self.assertEqual(agents.llm_config()['key'],'gsk_example')
    def test_provider_isolation(self):
        for env in ({"GROQ_API_KEY":"grok_dummy","LLM_BASE_URL":"https://api.groq.com/openai/v1"},
                    {"XAI_API_KEY":"gsk_dummy"}):
            with patch.dict(os.environ,env,clear=True),patch.object(agents.httpx,"post") as post:
                self.assertFalse(agents.llm_status()["configured"])
                with self.assertRaisesRegex(agents.ToolError,"mismatch"):agents.chat([])
                post.assert_not_called()
    def test_legacy_grok(self):
        with patch.dict(os.environ,{"LLM_API_KEY":"grok_dummy","LLM_BASE_URL":"https://api.groq.com/openai/v1","LLM_MODEL":"llama"},clear=True):
            self.assertEqual(agents.llm_status()["provider"],"api.grok.com")
            self.assertEqual(agents.llm_status()["model"],"grok-4.7")
            os.environ["LLM_API_KEY"]="grok_one grok_two"
            self.assertFalse(agents.llm_status()["configured"])
    def test_explicit_xai(self):
        env={"XAI_API_KEY":"xai-dummy","LLM_BASE_URL":"https://api.groq.com/openai/v1","LLM_MODEL":"llama","LLM_API_KEY":"gsk_old"}
        with patch.dict(os.environ,env,clear=True),patch.object(agents.httpx,"post",return_value=agents.httpx.Response(200,json={"output":[{"type":"message","content":[{"type":"output_text","text":"ok"}]}]})) as post:
            self.assertEqual(agents.chat([])["content"],"ok")
            self.assertEqual(post.call_args.args[0],"https://api.grok.com/v1/responses")
            self.assertEqual(post.call_args.kwargs["headers"]["Authorization"],"Bearer xai-dummy")
            self.assertNotIn("dummy",str(agents.llm_status()))
    def test_tools(self):
        msg=agents.grok_message({"output":[{"type":"function_call","name":"read","arguments":"{}","call_id":"call1"}]})
        req=agents.grok_request("test",[dict(role="assistant",**msg),dict(role="tool",tool_call_id="call1",content="ok")],[{"function":{"name":"read"}}])
        self.assertFalse(req["store"])
        self.assertEqual(req["input"][1],{"type":"function_call_output","output":"ok","call_id":"call1"})
        self.assertEqual(req["tools"][0]["name"],"read")
    def test_redact_error(self):
        error=agents.provider_error(agents.httpx.Response(400,text="no credits for secretTest"))
        self.assertIn("credits",error)
        self.assertNotIn("secretTest",error)
    def test_gateway(self):
        with patch.dict(os.environ,{"VERCEL":"1","PHARMAGUARD_PROVIDER":"gateway","LLM_API_KEY":"grok_dummy","LLM_BASE_URL":"https://wrong.invalid"},clear=True):
            self.assertFalse(agents.llm_status()["configured"])
            token=agents._oidc.set("test-identity")
            try:
                with patch.object(agents.httpx,"post",return_value=agents.httpx.Response(200,json={"choices":[{"message":{"content":"ok"}}]})) as post:
                    agents.chat([])
                    self.assertEqual(post.call_args.args[0],"https://ai-gateway.vercel.sh/v1/chat/completions")
                    self.assertEqual(post.call_args.kwargs["headers"]["Authorization"],"Bearer test-identity")
                    self.assertNotIn("test-identity",str(agents.llm_status()))
            finally:agents._oidc.reset(token)
    def test_runtime_url(self):
        from backend.db import runtime_url
        url=runtime_url("postgresql://test:[old]@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres","a@b","a"*20)
        self.assertIn("a%40b@",url)
        self.assertIn(":6543/postgres?sslmode=require",url)
        with self.assertRaises(ValueError):
            runtime_url("postgresql://test@bad.invalid/postgres","x","a"*20)
    def test_auth_failure(self):
        with patch.dict(os.environ,{'LLM_API_KEY':'example','LLM_BASE_URL':'https://api.groq.com/openai/v1/chat/completions','LLM_MODEL':'test'},clear=True),patch.object(agents.httpx,'post',return_value=agents.httpx.Response(401)) as post:
            stats=agents.RunStats(lambda *a:None)
            reset=agents._stats.set(stats)
            try:
                for _ in range(3):
                    with self.assertRaisesRegex(agents.ToolError,'401'):agents.chat([])
                self.assertEqual(post.call_count,1)
                self.assertEqual(post.call_args.args[0],'https://api.groq.com/openai/v1/chat/completions')
                self.assertNotIn('example',str(stats.as_dict()))
            finally:agents._stats.reset(reset)
if __name__=='__main__':unittest.main()
