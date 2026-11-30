# VendorGraph & Universal Intelligence Engine

An evidence-graded web intelligence and fintech supply-chain mapping platform built on Scrapingdog APIs, PostgreSQL (Neon) + Prisma 7, OpenAI Structured Outputs, and React + Tailwind v4.

## Architecture

- **`shared/` (`@vendorgraph/shared`):** Zod schemas and TypeScript types shared between server and web.
- **`server/` (`@vendorgraph/server`):**
  - `src/registry/`: Declarative `ApiSpec` definitions (`apis/<category>/<id>.ts`), maturity gate evaluator (`maturity.ts`), provider-reported reliability snapshot (`provider-status.snapshot.json`), and smoke runner (`smoke.ts`).
  - `src/executor/`: Generic HTTP executor with `SessionBudget`, 24h cache (`sha256(id + canonicalInput)`), in-session dedupe, per-provider `p-limit` concurrency (Scrapingdog 3, Nominatim 1 req/s, Semantic Scholar 1 req/s), retries (`500/1000/2000 ms` on network/429/5xx), circuit breaker (opens after 5 failures, half-open after 60 s), capability fallbacks, `ApiRequest` logging (with `api_key` redacted), and `IntegrationState` updates.
  - `src/providers/llm/`: `LlmProvider` interface and `OpenAILlmProvider` (Responses API + `zodTextFormat`, handling refusals and incomplete responses).
  - `src/engine/`: `understand.ts`, `plan.ts`, `playbooks/`, `session-runner.ts`, and `src/eval/` (12-question evaluation set & planner scorer).
  - `src/modules/vendorgraph/`: Company & Vendor specialist module (`security/target-validation.ts`, `extract/`, `catalog/providers.json`, `classify/`, `changes/`, `evidence/`, `graph/`, `investigation/runner.ts`).
- **`web/` (`@vendorgraph/web`):** Dark-first React + Vite + Tailwind v4 + React Router UI with collapsible sidebar (`AppShell`), `Ask`, `Research` (3-column + Evidence Drawer + SSE), `Research history`, `Company & Vendor` (Investigate + Industry React Flow / `d3-force` Graph + Blast Radius), `Integrations`, and `Settings`.

## Setup & Environment Variables

1. Install dependencies:
   ```bash
   npm install
   npm run build --workspace=shared
   ```
2. Copy environment templates:
   - `server/.env` (from `server/.env.example`):
     - `PORT=4000`, `WEB_ORIGIN=http://localhost:5173`
     - `DATABASE_URL` (Neon pooled URL), `DIRECT_URL` (Neon direct URL for migrations)
     - `SCRAPINGDOG_API_KEY`, `OPENAI_API_KEY`
     - `OPENAI_MODEL_CLASSIFY=gpt-6-luna`, `OPENAI_MODEL_EXPLAIN=gpt-6.2-sol`
     - `LLM_MODEL_PLAN`, `LLM_MODEL_EXTRACT`, `LLM_MODEL_REPORT` (optional; default to `OPENAI_MODEL_*`)
     - `DEFAULT_BUDGET_CREDITS=150`, `DEFAULT_MODE=standard`, `SCRAPINGDOG_CONCURRENCY=3`
     - `ENABLE_GOOGLE_JOBS=false`, `ENABLE_COMPANY_PROFILE=false`
     - `ARTIFACT_DIR=./data/artifacts`, `RAW_DIR=./data/raw`
     - Optional external keys: `EODHD_API_KEY`, `OPENALEX_API_KEY`, `SEMANTIC_SCHOLAR_API_KEY`, `NOMINATIM_USER_AGENT`
   - `web/.env` (from `web/.env.example`):
     - `VITE_API_BASE_URL=http://localhost:4000`
3. Run Prisma migration and start dev servers:
   ```bash
   cd server && npx prisma migrate dev --name init
   cd .. && npm run dev
   ```

## Registry & Maturity Gates

Endpoint maturity is computed from gates in `server/src/registry/maturity.ts` (never hardcoded):
- `DISCOVERED` -> `DOCUMENTED` -> `IMPLEMENTED` -> `TESTED` (real fixture in `server/test/fixtures/live/`) -> `LIVE_VERIFIED` (smoke pass within 24h) -> `PRODUCTION_READY` (playbook + >=10 calls + >=90% success + breaker & fallback).
- Current registered endpoints: **24** total (`2 TESTED` offline/free: `wayback.cdx`, `dns.lookup`; `22 IMPLEMENTED` awaiting live smoke sweeps with API keys).

### Adding a New Endpoint
1. Create `server/src/registry/apis/<category>/<id>.ts` exporting an `ApiSpec<I, O>` with `docsUrl`, `checkedAt`, `input` Zod schema, `sampleInput`, `creditCost`, `output` Zod schema, and `normalize`.
2. Register it in `server/src/registry/index.ts`.
3. Dry-run and execute smoke test:
   ```bash
   npm run registry:smoke -- --id=<id>
   npm run registry:smoke -- --id=<id> --yes
   ```

## Scrapingdog API Usage

| Registry ID | Endpoint | Purpose | Credits |
|---|---|---|---|
| `sd.web_scrape` | `GET /scrape` | Live & archived (`id_`) HTML fetch | 1 / 5 / 10 / 25 |
| `sd.screenshot` | `GET /screenshot` | Homepage visual evidence | 5 |
| `sd.account` | `GET /account` | Credit usage & limits | 0 |
| `sd.google_search_light` | `GET /google` | Fast organic SERP & domain enrichment | 5 |
| `sd.google_search` | `GET /google` | Full SERP fallback | 5 / 10 |
| `sd.google_news_v2` | `GET /google_news/v2` | Change corroboration & news | 5 |
| `sd.google_maps_search` | `GET /google_maps` | Local listings | 5 |
| `sd.google_maps_places` | `GET /google_maps/places` | Business details | 5 |
| `sd.google_maps_reviews` | `GET /google_maps/reviews` | Customer reviews | 5 |
| `sd.google_trends` | `GET /google_trends` | Demand & interest trends | 5 |
| `sd.blinkit_search` | `GET /blinkit/search` | Quick-commerce shelf prices | 5 (+1 pincode) |
| `sd.swiggy_instamart_search` | `GET /swiggy_instamart/search` | Quick-commerce fallback | 5 |
| `sd.amazon_search` | `GET /amazon/search` | Online marketplace prices | 1 |
| `sd.flipkart_search` | `GET /flipkart/search` | Online marketplace prices | 5 |
| `sd.google_finance` | `GET /google_finance` | Stock/index quotes | 5 |
| `sd.google_jobs` | `GET /google_jobs` | Optional (`ENABLE_GOOGLE_JOBS`) | 5 |
| `sd.linkedin_company` | `GET /profile` | Optional (`ENABLE_COMPANY_PROFILE`) | 10 (unverified) |

## Evidence States & VendorGraph Classes

- **Engine Claim States:** `OBSERVED`, `OFFICIAL`, `CORROBORATED`, `INFERRED`, `ESTIMATED`, `FORECAST` (scenario sections only), `UNVERIFIED`, `CONFLICTING`.
- **VendorGraph Relationship Classes:** `OBSERVED_TECHNICAL` (0.95; 0.7 inline script only), `OBSERVED_DNS` (0.8), `REPORTED` (0.7), `HIRING_SIGNAL` (0.4), `INFERRED` (max 0.5; 0.6 corroborated), `CANDIDATE` (max 0.3).

## Limitations & Disclosures

- **Observable web layer only:** VendorGraph inspects public HTML, script/link/iframe/img/form tags, DNS records, and public archives. It never claims visibility into internal backend infrastructure.
- **Financial research disclaimer:** Financial data is for research only — no buy/sell recommendations, no certain predictions, and market data may be delayed (EOD / 15+ min; NSE regular hours `09:15–15:30 IST`).

## Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run eval:plan
```
