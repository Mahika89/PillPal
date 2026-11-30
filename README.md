# PillPal

PillPal is a medication-label explorer with a React interface and a FastAPI backend. Search by brand or ingredient, choose a specific product, review its uses and warnings, and ask follow-up questions. Each answer links to the product’s full U.S. label and exposes the passages used.

![PillPal desktop showing a selected product and a sourced answer](docs/pillpal-desktop.webp)

[Mobile screenshot](docs/pillpal-mobile.webp)

## Architecture

```mermaid
flowchart LR
  U["React interface"] --> A["FastAPI"]
  A --> R["Product search and label retrieval"]
  R --> F["openFDA and DailyMed"]
  R --> E["Topic-specific label evidence"]
  A --> G["Question safety routing"]
  G --> E
  E --> M["Optional OpenAI generation"]
  M --> V["Citation and output checks"]
  V --> O["Answer and source passages"]
  E --> O
```

Search first checks three featured product summaries. Other queries use openFDA exact brand and ingredient matching with DailyMed search as a fallback. For a selected live product, the backend retrieves DailyMed SPL XML by set ID and falls back to openFDA label fields. Labeled sections are selected by topic. The backend sends only that topic and bounded evidence to the model. Follow-ups such as “Tell me more” use the previous topic supplied by the client.

A configured model rewrites the retrieved evidence in plain language. The API validates the response format and evidence IDs and rejects dosage-like output. If generation is unavailable or fails validation, PillPal returns a clearly labeled excerpt or the featured product’s editorial summary. Citation validation verifies passage references. Clinical accuracy and claim-level entailment require independent review.

## Run locally

Requires Python 3.12 and Node.js 24.

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
npm ci --prefix frontend
npm run build --prefix frontend
python -m uvicorn backend.main:app --port 8000
```

Open [localhost:8000](http://localhost:8000). To enable generation, set `OPENAI_API_KEY` and `OPENAI_MODEL` in the backend environment before starting Uvicorn. Both are optional for search and sourced responses. For Vite hot reload, run `npm run dev --prefix frontend` alongside FastAPI on port 8000. Vite proxies `/api` to FastAPI.

## API

Interactive docs are available at `/docs`.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Check availability and whether model credentials are configured |
| `GET /api/examples` | List featured medications |
| `GET /api/search?q=...` | Search brand and ingredient names |
| `GET /api/products/{id}` | Retrieve a label and its source URL |
| `POST /api/ask` | Submit `product_id`, `question`, and optional `previous_topic` |

## Safety and privacy

PillPal is an educational prototype. It routes recognized emergency language to emergency resources and declines requests for individualized dosing, interactions, and other personal medication advice. This screening is heuristic. The full product label and a pharmacist or clinician remain the references for medication decisions. Avoid entering personal health information. The app stores no conversation history on the server, and the model receives a topic and label evidence without the raw question. Keep credentials server-side and out of git.

## Verification and deployment

```bash
python -m unittest discover -s tests -v
npm run build --prefix frontend
```

Tests exercise featured and upstream retrieval, provider failure, follow-up context, safety routing, and generation with mocked valid and invalid model citations. GitHub Actions runs backend tests and the frontend build. For a container host, the Dockerfile builds the frontend and serves it alongside the API.

```bash
docker build -t pillpal .
docker run --rm -p 8000:8000 --env-file .env pillpal
```

### Hosted demo on Render

The repository includes a Docker Blueprint with a health check and a free web service. Import this repository as a Blueprint and enter a project-scoped key in Render’s secret field for `OPENAI_API_KEY`. Render passes the secret only to the backend. The configured model is `gpt-4.1-mini`.

The deployed service limits model attempts to 60 per rolling hour in its single Uvicorn process. Label excerpts remain available after that limit. Process restarts reset the counter. The OpenAI project should have its own usage controls.

## Sources

- [openFDA Drug Labeling API](https://open.fda.gov/apis/drug/label/)
- [DailyMed web services](https://dailymed.nlm.nih.gov/dailymed/app-support-web-services.cfm)
- Featured labels are linked per product in the application.
