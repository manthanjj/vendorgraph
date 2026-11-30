# What to send next (after E6)

Send one prompt per message. Wait for Antigravity's report, do "You check", then commit:
`git add -A && git commit -m "<step name>"`
If anything fails, send FIX (bottom of this file). Every prompt is complete; copy the whole block.

| # | Step | Owner |
|---|---|---|
| 1 | E7 Research + integrations routes | Dev A |
| 2 | V6 VendorGraph extraction + catalogue | Dev A |
| 3 | V7 VendorGraph investigation runner | Dev A |
| 4 | V8 VendorGraph LLM classification + evidence | Dev A |
| 5 | E8 Ask / Research UI + new navigation | Dev B |
| 6 | E9 Integrations catalogue UI | Dev B |
| 7 | V9 VendorGraph history + changes | Dev A |
| 8 | V10 VendorGraph enrichment + analytics | Dev A |
| 9 | V12 VendorGraph Investigate page | Dev B |
| 10 | V13 VendorGraph Company page + Evidence drawer | Dev B |
| 11 | V14 VendorGraph Graph + Blast radius | Dev B |
| 12 | E10 Breadth sweep (repeat per category) | Dev A |
| 13 | E11 External providers + more playbooks | Dev A |
| 14 | E12 Evaluation set | Dev A |
| 15 | FINAL Polish + README + done check | Both |

Dev B can start step 5 on a separate branch (`git checkout -b web`) as soon as step 1 is merged. Merge into master every couple of hours.
Time check: if it is getting late, stop after step 6 and rehearse the Bisleri demo; steps 7-11 add the VendorGraph demo.

---

## 1. E7 - Research and integrations routes

```
Read docs/SPEC-ENGINE.md sections 1, 8 and 12 (stage 7).
Implement these routes with Zod-validated requests (schemas in shared/) and the standard error shape {error:{code,message,details?}}:
- POST /api/research {question, mode?, location?, playbookHint?} -> 202 {id}
- GET /api/research (history, newest first), GET /api/research/:id (status, plan, credits, stopReason)
- GET /api/research/:id/events (SSE: understand, plan, task, api, claim, gap, report, done)
- GET /api/research/:id/report, GET /api/research/claims/:id/evidence
- POST /api/research/:id/followup {question}, POST /api/research/:id/deeper
- GET /api/integrations?category=&maturity=&enabled=&usedByPlaybook=&q=  (inventory + IntegrationState + our measured stats + latest ProviderStatusReading, kept as separate objects)
- GET /api/integrations/:id, POST /api/integrations/:id/smoke {confirm:true} (returns estimated credits when confirm is missing)
Keep all existing VendorGraph routes working. Rate-limit POST /api/research. Add route tests. Report the route list with real example responses from the Bisleri session created in E6.
```
You check: `curl localhost:4000/api/integrations` shows real maturity values and "not enough data" where calls are fewer than 10.

---

## 2. V6 - VendorGraph extraction and catalogue

```
CONTEXT: The repo now also follows docs/SPEC-ENGINE.md. All external calls must go through the engine executor and registry specs (server/src/executor, server/src/registry), not directly through old adapter functions. VendorGraph code lives under the "Company & Vendor" module. Do not create a second sidebar, router or API client.

Read docs/SPEC.md sections 1, 6 (steps 1, 3, 6, 7), 9 (stages 5 and 6) and 12.
Do VendorGraph Stages 5 and 6:
- src/security/target-validation.ts with unit tests: IP literals, localhost, IPv6 loopback, .local/.internal, private/link-local/reserved ranges after DNS resolution, non-http schemes, normalisation to the registrable domain with tldts. If the engine already has URL validation, extend that one file instead of creating a second.
- src/extract/: html-extractor.ts (script/link/iframe/img/form/a + hostnames inside inline scripts; relative URL resolution; tag, attribute, raw URL, 300-char context; first-party marking), page-picker.ts (login, signup, pricing, support, privacy pages; max 4), domains.ts.
- src/catalog/providers.json (~120 real, well-known providers with categories and registrable domains; only domains you are confident about; a source URL per entry where possible) and matcher.ts.
- Unit tests using real saved HTML fixtures (record them through the executor's scrape spec; store in test/fixtures/live/). Never execute scraped JavaScript.
Run typecheck, lint, tests. Stop and report test counts and catalogue entries per category.
```
You check: skim providers.json for wrong mappings (deck person).

---

## 3. V7 - VendorGraph investigation runner

```
CONTEXT: The repo now also follows docs/SPEC-ENGINE.md. All external calls must go through the engine executor and registry specs, not old adapter functions. VendorGraph code lives under the "Company & Vendor" module. Do not create a second sidebar, router or API client.

Read docs/SPEC.md section 6 (steps 1-7, 13, 14, stopping rules) and 9 (stage 7).
Do VendorGraph Stage 7:
- Investigation planner/runner/budget/state machine with InvestigationLog rows, reusing the engine executor for every call (budget reservation, cache, retries, breaker) and the engine's SSE helper.
- Routes under /api/vendorgraph/: POST investigations, GET investigations, GET investigations/:id, GET investigations/:id/events, POST investigations/:id/cancel.
- Stages FETCHING_LIVE (homepage with escalation, page picker, homepage screenshot), EXTRACTING, CLASSIFYING (catalogue only), GRAPHING (relationships with rule-based confidence from docs/SPEC.md section 6 step 13). Store artefacts with sha256.
- Run ONE live investigation of razorpay.com, budget 150, includeHistory=false. Report stages, credits, snapshots ok/failed, observations, relationships by class, and 5 example relationships with their evidence source URL.
Run typecheck, lint, tests. Stop and report.
```
You check: open one stored HTML artefact and find a reported provider domain in it.

---

## 4. V8 - VendorGraph LLM classification and Evidence Replay API

```
CONTEXT: The repo now also follows docs/SPEC-ENGINE.md. All external calls must go through the engine executor and registry specs; all LLM calls go through providers/llm (LlmProvider). VendorGraph code lives under the "Company & Vendor" module.

Read docs/SPEC.md sections 1 (rules 5, 6, 8), 6 (steps 8 and 13) and 9 (stages 8 and 9).
Do VendorGraph Stages 8 and 9:
- classify/llm-classifier.ts: one batched Structured Outputs call per investigation for unmatched third-party domains, input wrapped in <untrusted_page_data>, output schema exactly as docs/SPEC.md section 6 step 8, using LLM_MODEL_EXTRACT.
- classify/validators.ts: drop unknown/duplicate domainIds, out-of-enum values, over-length text; leave those domains CANDIDATE. Tests incl. an invented domainId and a prompt-injection snippet.
- Evidence rows for every relationship; GET /api/vendorgraph/relationships/:id/evidence (tier, confidence, rule used, source URL, capturedAt, archived flag, method, excerpt, screenshot artefact id, API call, sha256). Reuse the engine's evidence drawer data shape where possible.
- GET /api/artifacts/:id (images inline; HTML only as text/plain attachment) - reuse if the engine already has one.
- Re-run razorpay.com and report domains sent to the LLM, accepted, rejected, left CANDIDATE.
Run typecheck, lint, tests. Stop and report.
```
You check: two relationships' evidence responses have every field filled.

---

## 5. E8 - Ask, Research, evidence drawer, history, new navigation

```
Read docs/SPEC-ENGINE.md section 11 (Ask, Research) and docs/SPEC.md section 10 (sidebar rules).
Build the app shell once: layout with the collapsible sidebar (240px expanded / 64px icon rail, toggle with aria-expanded and aria-controls, Ctrl/Cmd+B, Motion width animation disabled under prefers-reduced-motion, state in localStorage inside try/catch, mobile overlay drawer with focus trap, Esc, backdrop, focus return; footer with credits and adapter status dots from /api/integrations).
Navigation: Ask, Research history, Company & Vendor, Integrations, Settings. Company & Vendor shows a placeholder "Investigate a company" page wired to POST /api/vendorgraph/investigations (full pages come later) - no dead links.
Build Ask (question input, Quick/Standard/Deep with budgets, optional location, 4 example questions, inline unsupported-question response), Research (left plan tasks, centre report sections with claim state badges, right live activity + budget bar + trimmed-task notice; stacked on mobile), the evidence drawer, history list, follow-up input, Go deeper, Export Markdown.
Dark-first, dense; every view has empty, loading, partial and error states; no invented numbers.
Run the Bisleri question from the UI in Standard mode and report what you saw, with screenshots if you can.
```
You check: sidebar toggle, shortcut and mobile drawer work; clicking a claim shows real evidence.

---

## 6. E9 - Integrations catalogue

```
Read docs/SPEC-ENGINE.md sections 6 and 11 (Integrations).
Build the Integrations page: searchable, filterable table of every inventory endpoint (name, category, maturity, enabled, last success, last failure, our success 24h/all-time, avg + P95 latency, errors, credits used, docs link, status link); filters by category, maturity, enabled, used-by-playbook; tiles counting endpoints per maturity from IntegrationState; per-endpoint detail with two separate panels: "Reported by Scrapingdog (read at <time>)" from ProviderStatusReading or NOT VERIFIED, and "Measured by us" (below 10 calls: "not enough data"; P95 only with 20+ calls); circuit-breaker badge; Run smoke test button that shows the estimated credits and asks to confirm.
Never display a metric that is not in the database. Report with screenshots.
```
You check: tiles add up to the inventory total; Google Light Search shows 89.34% under "Reported by Scrapingdog".

---

## 7. V9 - VendorGraph history and change detection

```
CONTEXT: The repo now also follows docs/SPEC-ENGINE.md. All external calls go through the engine executor and registry specs (Wayback CDX and scrape specs already exist). VendorGraph code lives under the "Company & Vendor" module.

Read docs/SPEC.md section 6 (steps 10, 11) and 9 (stage 10).
- FETCHING_HISTORY: CDX for homepage and login page; captures nearest 180 and 365 days ago; fetch via the scrape spec (dynamic=false) using the id_ URL form; archived snapshots with capturedAt = capture time; extract observations.
- DIFFING: changes/diff.ts and migration.ts exactly as docs/SPEC.md section 6 step 11 (failed snapshots never create REMOVED; "Possible migration" INFERRED at 0.4).
- GET /api/vendorgraph/companies/:id/snapshots and /changes.
- Unit tests for diff and migration rules.
- Live run: groww.in with includeHistory=true. Report snapshots (live/archived/failed), changes, migration hypotheses with evidence.
Run typecheck, lint, tests. Stop and report.
```

---

## 8. V10 - VendorGraph enrichment, corroboration, analytics

```
CONTEXT: The repo now also follows docs/SPEC-ENGINE.md. All external calls go through the engine executor and registry specs; LLM calls through providers/llm. VendorGraph code lives under the "Company & Vendor" module.

Read docs/SPEC.md sections 6 (steps 5, 9, 12), 7, 8 and 9 (stages 11 and 12).
- DNS observations (OBSERVED_DNS) via the dns spec.
- ENRICHING: Google Light Search for up to 5 low-confidence LLM domains, then a second LLM pass with results as untrusted data.
- Corroboration: Google News v2 for up to 3 added/removed providers; REPORTED evidence; migration confidence 0.6 when corroborated.
- graph/: shared-providers.ts, concentration.ts (shares + Herfindahl per category), blast-radius.ts (optional from/to window on evidence observedAt).
- Routes under /api/vendorgraph/: companies, companies/:id (Dependency DNA), providers, providers/:id/blast-radius, graph, evidence, stats.
- Unit tests for concentration and blast radius (with and without a window).
- Live: investigate cashfree.com and zerodha.com (budget 150 each). Report shared providers across all investigated companies and the blast radius of the most shared provider.
Run typecheck, lint, tests. Stop and report.
```

---

## 9. V12 - VendorGraph Investigate page

```
CONTEXT: Use the existing app shell, sidebar, router and API client from E8. VendorGraph pages live under "Company & Vendor".

Read docs/SPEC.md section 10 (Investigate).
Replace the Company & Vendor placeholder with the Investigate page: domain or name input (a name shows candidate domains to confirm), budget (default 150), include-history switch; run view with stage stepper (done/running/skipped/failed), API activity log from SSE (time, api, params summary, credits, ms, cache, status), live discoveries with tier badges, credits bar, cancel, PARTIAL banner. Reuse components from the Research screen where they fit.
Run mobikwik.com from the UI and report. Run typecheck, lint, tests. Stop and report.
```

---

## 10. V13 - VendorGraph Company page and Evidence drawer

```
CONTEXT: Use the existing app shell and components. VendorGraph pages live under "Company & Vendor". Reuse the engine's evidence drawer component, extended for VendorGraph fields - do not build a second drawer.

Read docs/SPEC.md section 10 (Companies, Evidence drawer).
Build the Companies list and company page with tabs:
- Dependency DNA: table grouped by category (provider, tier, confidence, first seen, last seen, evidence count) + category strip.
- Changes: snapshot timeline (live/archived/failed), pick two, Added/Removed/Changed columns, "Possible migration" callout with confidence and reasoning.
- Evidence: filtered evidence table.
Evidence drawer from any relationship: tier, confidence and rule, source URL, capture time with "archived" badge, method, excerpt as escaped text with the domain highlighted, screenshot thumbnail, API call, sha256.
Run typecheck, lint, tests. Stop and report.
```

---

## 11. V14 - VendorGraph Graph and Blast radius

```
CONTEXT: Use the existing app shell and components. VendorGraph pages live under "Company & Vendor".

Read docs/SPEC.md sections 7 and 10 (Graph).
Build the Graph view with a mode switch:
- Industry: React Flow (@xyflow/react with its CSS), company squares, provider circles with category icons, edges styled by tier, d3-force layout computed once per filter change, filters (min tier default Observed, category, company), neighbour highlight, edge click opens the evidence drawer, controls + minimap.
- Blast radius: provider search, provider at centre, rings by tier (hand-written radial layout), date window (as-of / between), side table, "Scenario" label for hypotheticals.
Test polyfill.io with window 2024-02-01 to 2024-06-30 and report the real result (zero is valid). Run typecheck, lint, tests. Stop and report.
```

---

## 12. E10 - Breadth sweep (send once per category)

Categories in this order: search, local, news_trends, commerce, quick_commerce, social_video, jobs, academic, travel, ai, web_tools.

```
Read docs/SPEC-ENGINE.md sections 4, 5 and 12 (stage 10). Category: <CATEGORY>.
Using reviewed harvester drafts (ask me if a draft is not reviewed), write specs for every in-scope endpoint in this category. Run the smoke sweep for this category only (show estimated credits, then run with --yes). Write output schemas and normalisers from the real responses, add fixture tests, and add or update the playbook that uses this category. Report: endpoints and their maturity, failures with reasons (missing params, access, location), credits spent.
```
You check: maturity tiles on the Integrations page go up after each category.

---

## 13. E11 - External providers and more playbooks

```
Read docs/SPEC-ENGINE.md sections 1 (rule 11) and 10. Add specs for EODHD, Frankfurter, OpenAlex, Semantic Scholar and Nominatim with their documented limits (Nominatim max 1 request/second app-wide, custom User-Agent, OSM attribution, caching; Semantic Scholar 1 request/second; OpenAlex free key). Missing keys disable a spec with a visible reason. Add financial_snapshot (with the safety rules), academic and local_landscape playbooks. Run "Analyze Tata Motors for tomorrow" in QUICK mode and report, including the market-hours and delay disclosures.
```

---

## 14. E12 - Evaluation

```
Read docs/SPEC-ENGINE.md section 12 (stage 12). Create the 12-question evaluation set with expected and forbidden capabilities, a script that runs planning only (no API calls) and scores each question (correct playbook, required capabilities, no forbidden APIs, budget respected), then run 3 questions live. Fix planner prompt issues you find. Report scores before and after.
```

---

## 15. FINAL - Polish, README, done check (E13 + V16 merged)

```
Read docs/SPEC-ENGINE.md sections 11, 13 and 14, and docs/SPEC.md section 13.
- Responsive pass at 375, 768, 1024, 1440 px; keyboard navigation through every page; prefers-reduced-motion respected.
- Run the full test suite and fix failures.
- Live runs: the Bisleri question (Standard) and VendorGraph on paytm.com; fix anything that breaks.
- README.md: architecture, registry and maturity counts (read from the database), how to add an endpoint, how each Scrapingdog API is used, evidence states, VendorGraph module, limitations (observable web layer only; research, not advice), setup and env vars, demo steps.
- Check both Definitions of done item by item and report each as done / not done.
Stop and report.
```

---

## Reusable prompts

FIX:
```
Step <N> failed: <what you saw, paste the error>. Find the root cause, fix it without unrelated changes, add a test that would catch it, rerun typecheck, lint and tests, and report.
```
STATUS:
```
Re-read docs/SPEC-ENGINE.md and docs/SPEC.md. Report which stages are complete, partial or broken, and current maturity counts per category from the database. No code changes.
```
GUARDRAIL:
```
Stop. Re-read docs/SPEC-ENGINE.md section 1 and docs/SPEC.md section 12. List and remove any invented endpoint, parameter, metric, runtime fixture or hard-coded result. Replace with real calls or proper empty/disabled states. Report what you removed.
```
