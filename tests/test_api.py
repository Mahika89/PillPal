import json
import os
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from fastapi.testclient import TestClient

from backend import main

ID = next(iter(main.EXAMPLES))
LIVE = "46d195f4-3e1b-45af-be07-61f36cf94220"
SPL = b'''<document xmlns="urn:hl7-org:v3"><title>Example Label</title>
<component><structuredBody><component><section><code code="34067-9"/>
<text><paragraph>For a labeled use.</paragraph></text></section></component>
</structuredBody></component></document>'''


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)
        self.addCleanup(self.client.close)

    def ask(self, question, **kwargs):
        return self.client.post("/api/ask", json={"product_id": ID, "question": question, **kwargs})

    def test_featured_search_and_source(self):
        with patch.object(main, "upstream", new_callable=AsyncMock) as upstream:
            match = self.client.get("/api/search", params={"q": "Tylenol"}).json()["matches"][0]
            response = self.client.get("/api/products/" + match["id"]).json()
            self.assertIn("dailymed.nlm.nih.gov", response["source"])
            self.assertTrue(response["sections"]["warnings"])
            upstream.assert_not_called()

    def test_live_search_and_daily_label(self):
        request = httpx.Request("GET", main.FDA)
        hit = {"openfda": {"brand_name": ["Product"], "spl_set_id": [LIVE]}}
        with patch.object(main, "upstream", new_callable=AsyncMock) as upstream:
            upstream.side_effect = [httpx.Response(200, request=request, json={"results": [hit]}),
                                    httpx.Response(200, request=request, content=SPL)]
            self.assertEqual(self.client.get("/api/search?q=Product").json()["matches"][0]["id"], LIVE)
            self.assertEqual(self.client.get("/api/products/" + LIVE).json()["sections"]["uses"],
                             "For a labeled use.")
            self.assertIn("dailymed", upstream.await_args.args[0])

    def test_dailymed_search_fallback(self):
        with patch.object(main, "upstream", new_callable=AsyncMock) as upstream:
            upstream.side_effect = [httpx.ConnectError("unavailable"),
                                    httpx.Response(200, json={"data": [{"setid": LIVE, "title": "Example"}]})]
            data = self.client.get("/api/search?q=Example").json()
            self.assertEqual(data["matches"][0]["id"], LIVE)
            self.assertIn("dailymed", upstream.await_args.args[0])

    def test_provider_outage_is_retryable(self):
        with patch.object(main, "upstream", side_effect=httpx.ConnectError("offline")):
            response = self.client.get("/api/search?q=Example")
            self.assertEqual(response.status_code, 503)

    def test_safe_fallback_and_followup(self):
        with patch.object(main, "generate", side_effect=httpx.ConnectError("offline")):
            data = self.ask("Tell me more", previous_topic="warnings").json()
        self.assertEqual(data["mode"], "editorial")
        self.assertEqual(data["evidence"][0]["id"], "warnings")

    def test_personal_advice_and_emergency_bypass_generation(self):
        with patch.object(main, "generate", new_callable=AsyncMock) as generate:
            self.assertEqual(self.ask("Can I combine these?").json()["mode"], "safety")
            self.assertIn("emergency services", self.ask("I took too much").json()["answer"])
            generate.assert_not_called()

    def test_label_query_injection_rejected(self):
        response = self.client.get("/api/search", params={"q": 'drug" OR *'})
        self.assertEqual(response.status_code, 400)

    def test_response_generation_checks_citations_and_never_sends_question(self):
        sent = []

        def provider(payload):
            def handler(request):
                sent.append(json.loads(request.content))
                return httpx.Response(200, json={"output": [{"content": [{"type": "output_text",
                    "text": json.dumps(payload)}]}]})
            return httpx.AsyncClient(transport=httpx.MockTransport(handler))

        good = provider({"summary": "This label describes temporary relief of minor pain.",
                         "evidence_ids": ["uses"]})
        bad = provider({"summary": "This answer has an unknown citation.", "evidence_ids": ["invalid"]})
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-only", "OPENAI_MODEL": "test-only"}):
            with patch.object(main.httpx, "AsyncClient", return_value=good):
                result = self.ask("What is this used for?").json()
            with patch.object(main.httpx, "AsyncClient", return_value=bad):
                fallback = self.ask("What is this used for?").json()
        self.assertEqual(result["mode"], "ai")
        self.assertEqual(result["evidence"][0]["id"], "uses")
        self.assertEqual(fallback["mode"], "editorial")
        self.assertFalse(sent[0]["store"])
        self.assertNotIn("What is this used for?", sent[0]["input"])


if __name__ == "__main__":
    unittest.main()
