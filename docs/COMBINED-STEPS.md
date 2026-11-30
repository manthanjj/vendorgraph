# Continuing from VendorGraph Step 5 - combined order

You finished VendorGraph Steps 1-5 (spec saved, scaffold, database, Scrapingdog client, all adapters). Keep the same repo. Follow this order. "E" = engine-antigravity-steps.md, "V" = vendorgraph-antigravity-steps.md. Send the prompts below where they say MODIFIED; send the others exactly as written in their files.

Before starting: commit everything (`git add -A && git commit -m "vendorgraph steps 1-5"`).

| Order | Prompt | Why |
|---|---|---|
| 1 | E1 MODIFIED (below) | Audit + save engine spec, knowing V1-V5 exist |
| 2 | E2 MODIFIED (below) | New tables; extend existing ApiRequest instead of re-creating it |
| 3 | E3 MODIFIED (below) | Turn your existing client + adapters into the executor + registry (no duplicate) |
| 4 | E4 as written | Inventory + harvester |
| 5 | E5 MODIFIED (below) | Migrate the adapters you already built into specs; reuse their fixtures |
| 6 | E6 as written | Engine core + Bisleri question |
| 7 | E7 as written | Research + integrations routes |
| 8 | V6, V7, V8 with the PREFIX below | VendorGraph extraction, runner, LLM classification - on the new executor |
| 9 | E8 as written | Ask / Research UI + new nav (replaces V11's shell) |
| 10 | E9 as written | Integrations catalogue |
| 11 | V9, V10 with the PREFIX | VendorGraph history, enrichment, analytics |
| 12 | V12, V13, V14 with the PREFIX | VendorGraph Investigate, Company page, Graph - under "Company & Vendor" |
| 13 | E10 (repeat per category), E11, E12 | Breadth, external providers, evaluation |
| 14 | E13 + V16 merged | Polish, README, definition of done for both |

Skip V11 (frontend shell) and V15 (overview/evidence/settings): E8 builds the shell and nav, and Settings/Integrations are covered by E9. If the clock runs short, stop after order 10 and demo the engine; VendorGraph's Company & Vendor module can show its live investigation API from order 8.

---

## E1 MODIFIED - Audit only + save engine spec

```
We are evolving this repo into a research engine. IMPORTANT CONTEXT: docs/SPEC.md is the VendorGraph spec, and its build stages 1-5 are already done (scaffold, database, Scrapingdog client, adapters for scrape, screenshot, account, Google Search, Google News, Google Jobs, Company Profile, Wayback CDX, DNS, OpenAI, plus /api/integrations). Those must be KEPT and extended, never duplicated.
1. Save the spec below exactly as written to docs/SPEC-ENGINE.md. Do not modify docs/SPEC.md.
2. Do Stage 1 (Audit) from section 12 of SPEC-ENGINE ONLY: read the repo, run git status, tests and build.
3. Report: inventory classified Keep / Improve / Refactor / Replace / Remove-if-unnecessary; specifically map each existing VendorGraph file (integrations/adapter.ts, integrations/scrapingdog/*, Prisma models, /api/integrations, fixtures) to where it will live in the engine architecture (registry spec, executor, IntegrationState, etc.); list naming conflicts (env vars, model names, folder names) and your proposed resolution keeping existing names where possible.
No code changes except creating docs/SPEC-ENGINE.md. Stop after the report.

=== SPEC START ===
<paste the whole contents of engine-antigravity-prompt.md here>
=== SPEC END ===
```
You check: the mapping table shows every existing adapter being reused.

## E2 MODIFIED - Database additions

```
Read docs/SPEC-ENGINE.md sections 1, 9 and 12 (stage 2) and the audit you just wrote.
Add the new engine models in a NEW migration. The existing VendorGraph ApiRequest model must be EXTENDED (add taskId, registryId, retryCount, errorType, providerMeta as optional fields), not replaced. Do not drop or rename any VendorGraph model or field. Run the migration, regenerate the client, run all tests, and confirm /api/health and /api/integrations still work. Stop and report.
```

## E3 MODIFIED - Executor from your existing client

```
Read docs/SPEC-ENGINE.md sections 4, 5, 7 and 10 (LLM), and docs/SPEC.md section 4.
Refactor, do not rewrite:
- The existing integrations/scrapingdog/client.ts (timeouts, retries, p-limit, cache, credits, ApiRequest logging) becomes the core of server/src/executor/. Add what is missing: circuit breaker per registry id, fallback by capability, in-session dedupe, errorType/retryCount/providerMeta logging, IntegrationState updates.
- integrations/adapter.ts types become registry/types.ts (ApiSpec). Keep re-exports at the old paths so existing imports and tests still compile.
- The existing OpenAI adapter becomes providers/llm/ behind the LlmProvider interface. Keep the existing env names (OPENAI_MODEL_CLASSIFY, OPENAI_MODEL_EXPLAIN) working and add LLM_MODEL_PLAN, LLM_MODEL_EXTRACT, LLM_MODEL_REPORT, defaulting to the existing values if unset.
Keep all existing tests passing; add tests for breaker, fallback, dedupe, budget refusal. Stop and report.
```

## E5 MODIFIED - Specs from your existing adapters

```
Read docs/SPEC-ENGINE.md sections 4, 5, 6 and 12 (stage 5).
1. Convert every adapter that already exists (scrape, screenshot, account, Google Search, Google News v2, Google Jobs, Company Profile, Wayback CDX, DNS) into registry specs. Reuse their existing Zod schemas and fixtures: move fixtures from server/test/fixtures/ to server/test/fixtures/live/ (they are real recorded responses) and update test paths.
2. Add new specs for the remaining MVP endpoints: Google Light Search, Google Maps Search, Maps Places, Maps Reviews, Google Trends, Blinkit Search, Swiggy Instamart Search, Amazon Search, Flipkart Search, Google Finance - each copied from its docs page.
3. Implement registry/smoke.ts and run it ONLY for the new specs (existing ones already have fixtures). Seed provider-status.snapshot.json exactly as in section 6.
Report each endpoint's maturity and anything that differed from the docs.
```

---

## PREFIX for every VendorGraph prompt from V6 onward

Paste this line at the top of V6, V7, V8, V9, V10, V12, V13, V14 and V16:

```
CONTEXT: The repo now also follows docs/SPEC-ENGINE.md. All external calls in this step must go through the engine executor and registry specs (server/src/executor, server/src/registry), not directly through old adapter functions. VendorGraph code lives under the "Company & Vendor" module; its pages must use the new layout and nav from SPEC-ENGINE section 11. Do not create a second sidebar, router or API client.
```

---

## Reusable prompts (from either file) still apply: FIX, STATUS, GUARDRAIL, SPEC CHANGE.
