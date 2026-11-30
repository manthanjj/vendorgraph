# Universal Intelligence Engine - feeding Antigravity one step at a time

Send one prompt per message, wait for the report, do the "You check" items, commit, then send the next. If something fails, send FIX (bottom). Prompt 1 saves the spec into the repo as `docs/SPEC-ENGINE.md`; later prompts point to it.

Parallel work: Dev A runs steps 1-7, 10-12 (backend). Dev B runs steps 8-9 and 13 on a `web` branch once step 7's routes exist (before that, build screens with real empty states). Deck person: reviews harvester drafts (step 4 onward) and reads more status pages.

---

## Step 1 - Audit only + save spec

```
We are evolving this existing VendorGraph repo into a research engine. Below is the full spec.
1. Save it exactly as written to docs/SPEC-ENGINE.md.
2. Do Stage 1 (Audit) from section 12 ONLY: read the whole repo (tree, package.json files, Prisma schema, routes, services, components, tests, env example variable NAMES only), run git status, tests and build.
3. Report: an inventory table classifying each part Keep / Improve / Refactor / Replace / Remove-if-unnecessary with a one-line reason; what works; what is broken; existing Scrapingdog integrations; test/build results; uncommitted changes you must preserve.
Make NO code changes except creating docs/SPEC-ENGINE.md. Stop after the report.

=== SPEC START ===
<paste the whole contents of engine-antigravity-prompt.md here>
=== SPEC END ===
```
You check: nothing changed except the new file; the audit matches what you know is built.

## Step 2 - Database additions

```
Read docs/SPEC-ENGINE.md sections 1, 9 and 12 (stage 2).
Add the new Prisma models and the ApiRequest extensions as a NEW migration. Do not change or drop VendorGraph models. Run the migration, regenerate the client, run all existing tests, and confirm VendorGraph's health endpoint and one existing VendorGraph route still work. Stop and report.
```
You check: Neon shows the new tables; VendorGraph pages still load.

## Step 3 - Registry types, executor, LLM provider

```
Read docs/SPEC-ENGINE.md sections 4, 5, 7 and 10 (LLM).
Implement registry/types.ts, registry/index.ts (empty registry is fine), executor/ (credit reservation, Postgres cache, in-session dedupe, per-provider concurrency, retries with backoff, circuit breaker, fallback by capability, ApiRequest logging with errorType/retryCount/providerMeta, IntegrationState updates), and providers/llm/ (LlmProvider interface + OpenAI implementation with Structured Outputs and Zod re-validation; model ids from env).
Unit tests with mocked HTTP: timeout, 429 then success, 5xx exhaustion, breaker opens after 5 failures and half-opens after 60 s, fallback used, cache hit, budget refusal, secrets never in logged params. Stop and report test results.
```

## Step 4 - Inventory and docs harvester

```
Read docs/SPEC-ENGINE.md sections 5 and 12 (stage 4).
1. Build server/src/registry/inventory.json: every endpoint from https://www.scrapingdog.com/apis/, https://www.scrapingdog.com/status/apis/ and https://www.scrapingdog.com/documentation/, deduplicated by endpoint, each with name, category, docsUrl, statusUrl (if any), maturity DISCOVERED, inScope + reason. Parameter modes are not separate entries. Report the total count and counts per category.
2. Build the harvester: for each docs page, fetch the Markdown version (append .md on docs.scrapingdog.com) or the HTML page, extract endpoint, parameters (required/optional), credit cost; write drafts to registry/harvester/drafts/<id>.json with the source text saved alongside. Drafts must never be loaded by the registry.
Run the harvester on 5 pages first and show me the drafts. Stop and report.
```
You check: drafts match the docs pages (deck person reviews).

## Step 5 - MVP specs, smoke runner, reliability snapshot

```
Read docs/SPEC-ENGINE.md sections 4, 5, 6 and 12 (stage 5).
Write reviewed specs for the MVP endpoints listed in stage 5, each copied from its docs page (docsUrl, checkedAt; reviewedBy left for me to fill). Implement registry/smoke.ts (prints estimated credits; requires --yes). Run a smoke sweep for these endpoints only, save fixtures to test/fixtures/live/, write output schemas and normalisers FROM THE REAL RESPONSES, add fixture-based unit tests. Seed provider-status.snapshot.json exactly with the readings in section 6 and load them into ProviderStatusReading. Report each endpoint's resulting maturity and any parameter that differed from the docs.
```
You check: fill `reviewedBy` for each spec you checked; maturity counts look right.

## Step 6 - Engine core + business playbook

```
Read docs/SPEC-ENGINE.md section 8.
Implement engine/ (understand, plan, estimate, collect, normalize, resolve, reason, validate-claims, gaps, synthesize) and session-runner.ts with SSE events, modes and stop reasons, plus the business_opportunity and universal playbooks.
Tests: plan with an unknown registryId rejected; invalid input rejected; claim citing a missing evidence id dropped; number not present in evidence dropped or forced to ESTIMATED with computation; injected instruction inside a record ignored; a failing provider produces a gap, not a crash; budget trimming records trimmed tasks.
Then run live in STANDARD mode: "How can I start a Bisleri water distribution business in Jaipur?" Report: tasks planned, APIs called, fallbacks, credits, claims accepted/dropped, sections produced, stop reason.
```
You check: open 3 claims' evidence in the DB; they are real.

## Step 7 - API routes

```
Read docs/SPEC-ENGINE.md section 12 (stage 7). Implement the research and integrations routes with Zod-validated requests and the standard error shape. Add route tests. Report the route list with example responses from the Bisleri session.
```

## Step 8 - Ask, Research, evidence drawer, history (web)

```
Read docs/SPEC-ENGINE.md section 11 (Ask, Research). Build Ask, Research (three columns desktop, stacked mobile), the evidence drawer, history list, follow-up, Go deeper, Export Markdown. Reuse the existing layout and collapsible sidebar; update nav to: Ask, Research history, Company & Vendor, Integrations, Settings. Make sure every VendorGraph page is reachable under Company & Vendor. Run the Bisleri question from the UI and report.
```

## Step 9 - Integrations catalogue (web)

```
Read docs/SPEC-ENGINE.md sections 6 and 11 (Integrations). Build the catalogue table, filters, search, maturity tiles, per-endpoint panels "Reported by Scrapingdog (read at ...)" and "Measured by us", breaker badge, Run smoke test (credit confirmation). Below 10 calls show "not enough data". Never show a metric that is not in the DB. Report with screenshots.
```

## Step 10 - Breadth sweep, category by category

Send once per category (search, local, news_trends, commerce, quick_commerce, social_video, jobs, academic, travel, ai, web_tools):
```
Read docs/SPEC-ENGINE.md sections 4, 5 and 12 (stage 10). Category: <CATEGORY>.
Using reviewed harvester drafts (ask me if a draft is not reviewed), write specs for every in-scope endpoint in this category. Run the smoke sweep for this category only (show credits, then run with --yes). Write output schemas and normalisers from the real responses, add fixture tests, and add or update the playbook that uses this category. Report: endpoints and their maturity, failures with reasons (missing params, access, location), credits spent.
```
You check: maturity counts on the Integrations page went up; failures have clear reasons.

## Step 11 - External providers

```
Read docs/SPEC-ENGINE.md section 10. Add specs for EODHD, Frankfurter, OpenAlex, Semantic Scholar and Nominatim with their documented limits (Nominatim 1 req/s app-wide, custom User-Agent, attribution; Semantic Scholar 1 req/s). Missing keys disable a spec with a visible reason. Add financial_snapshot (with the safety rules in section 1 rule 11), academic and local_landscape playbooks. Run "Analyze Tata Motors for tomorrow" in QUICK mode and report.
```

## Step 12 - Evaluation

```
Read docs/SPEC-ENGINE.md section 12 (stage 12). Create the 12-question evaluation set with expected and forbidden capabilities, a script that runs planning only (no API calls) and scores each question, then run 3 of them live. Fix planner prompt issues you find. Report scores before and after.
```

## Step 13 - Polish and README

```
Read docs/SPEC-ENGINE.md sections 11, 13 and 14. Responsive pass (375/768/1024/1440), keyboard, reduced motion; README with architecture, registry and maturity counts (from the DB), how to add an endpoint, limitations and financial disclaimer; check the Definition of done item by item. Report.
```

---

## Reusable prompts

FIX:
```
Step <N> failed: <what you saw / error>. Find the root cause, fix it without unrelated changes, add a test that would catch it, rerun typecheck, lint and tests, and report.
```
STATUS:
```
Re-read docs/SPEC-ENGINE.md. Report which stages are complete, partial or broken, and current maturity counts per category from the database. No code changes.
```
GUARDRAIL:
```
Stop. Re-read docs/SPEC-ENGINE.md section 1. List and remove any invented endpoint, parameter, metric, fixture used at runtime, or hard-coded result. Replace with real calls or proper empty/disabled states. Report what you removed.
```
SPEC CHANGE:
```
Update docs/SPEC-ENGINE.md section <X>: <change>. Update dependent code and tests. Report.
```
