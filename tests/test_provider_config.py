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
