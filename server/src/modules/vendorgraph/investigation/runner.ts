import { EventEmitter } from "node:events";
import { loadEnv } from "../../../config/env.js";
import { SessionBudget } from "../../../executor/budget.js";
import { type Executor, getExecutor } from "../../../executor/executor.js";
import { DnsAdapter } from "../../../integrations/dns/dns.js";
import {
  buildWaybackRawUrl,
  parseWaybackTimestamp,
} from "../../../integrations/wayback/cdx.js";
import { getLlmProvider } from "../../../providers/llm/factory.js";
import type { LlmProvider } from "../../../providers/llm/types.js";
import { sdGoogleNewsV2Spec } from "../../../registry/apis/news/sd-google-news-v2.js";
import { sdGoogleSearchLightSpec } from "../../../registry/apis/search/sd-google-search-light.js";
import { sdScreenshotSpec } from "../../../registry/apis/web/sd-screenshot.js";
import { sdWebScrapeSpec } from "../../../registry/apis/web/sd-web-scrape.js";
import { waybackCdxSpec } from "../../../registry/apis/web/wayback-cdx.js";
import { extractRegistrableDomain } from "../extract/domains.js";
import {
  getCatalogDomainSet,
  matchCatalogDomain,
} from "../catalog/matcher.js";
import {
  computeSnapshotDiffs,
  type SnapshotForDiff,
  type SnapshotProviderPresence,
} from "../changes/diff.js";
import { detectPossibleMigrations } from "../changes/migration.js";
import {
  classifyUnknownDomains,
  type UnknownDomainInput,
} from "../classify/llm-classifier.js";
import { storeBinaryArtifact, storeHtmlArtifact } from "../evidence/store.js";
import {
  type ExtractedObservation,
  extractObservationsFromHtml,
} from "../extract/html-extractor.js";
import {
  pickKeyPages,
  type VendorGraphPageType,
} from "../extract/page-picker.js";
import {
  buildDeterministicExplanation,
  computeRelationshipConfidence,
  type VgRelationshipClass,
} from "../graph/confidence.js";
import {
  type DnsLookupFn,
  validateTarget,
} from "../security/target-validation.js";
import {
  type InvestigationRecord,
  PrismaVendorGraphStore,
  type VendorGraphStore,
} from "./store.js";

const MAX_CONCURRENT_INVESTIGATIONS = 2;
const WALL_TIME_LIMIT_MS = 120_000;

export interface VendorGraphSseEvent {
  type: "stage" | "log" | "api" | "discovery" | "done";
  investigationId: string;
  timestamp: string;
  data: Record<string, unknown>;
}

export function pickNearestArchivedCaptures(
  rows: string[][],
  now = new Date(),
): Array<{ timestamp: string; original: string; capturedAt: Date; archiveUrl: string }> {
  const captures: Array<{
    timestamp: string;
    original: string;
    capturedAt: Date;
    archiveUrl: string;
  }> = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length < 4) continue;
    if (i === 0 && r[0] === "timestamp") continue;
    const timestamp = String(r[0]);
    const original = String(r[1]);
    if (!/^\d{14}$/.test(timestamp)) continue;
    captures.push({
      timestamp,
      original,
      capturedAt: parseWaybackTimestamp(timestamp),
      archiveUrl: buildWaybackRawUrl(timestamp, original),
    });
  }
  if (captures.length === 0) return [];

  const targets = [180, 365].map(
    (days) => now.getTime() - days * 24 * 60 * 60 * 1000,
  );
  const picked = new Map<string, (typeof captures)[number]>();
  for (const targetMs of targets) {
    let best = captures[0]!;
    let bestDiff = Math.abs(best.capturedAt.getTime() - targetMs);
    for (const cap of captures) {
      const diff = Math.abs(cap.capturedAt.getTime() - targetMs);
      if (diff < bestDiff) {
        best = cap;
        bestDiff = diff;
      }
    }
    picked.set(best.timestamp, best);
  }
  return [...picked.values()];
}

function isBotChallengeHtml(html: string): boolean {
  if (Buffer.byteLength(html, "utf8") < 5 * 1024) return true;
  const lower = html.toLowerCase();
  return (
    lower.includes("just a moment") ||
    lower.includes("access denied") ||
    lower.includes("attention required") ||
    lower.includes("verify you are human")
  );
}

export class InvestigationRunner {
  private readonly bus = new EventEmitter();
  private readonly activeCompanyIds = new Set<string>();
  private readonly cancelledIds = new Set<string>();
  private activeCount = 0;

  constructor(
    public readonly store: VendorGraphStore = new PrismaVendorGraphStore(),
    private readonly executor: Executor = getExecutor(),
    private readonly dnsLookup?: DnsLookupFn,
    private readonly artifactDir?: string,
    private readonly llm: LlmProvider = getLlmProvider(),
  ) {}

  emit(
    investigationId: string,
    type: VendorGraphSseEvent["type"],
    data: Record<string, unknown>,
  ): void {
    this.bus.emit(investigationId, {
      type,
      investigationId,
      timestamp: new Date().toISOString(),
      data,
    } satisfies VendorGraphSseEvent);
  }

  subscribe(
    investigationId: string,
    listener: (ev: VendorGraphSseEvent) => void,
  ): () => void {
    this.bus.on(investigationId, listener);
    return () => {
      this.bus.off(investigationId, listener);
    };
  }

  async startInvestigation(input: {
    target: string;
    budgetCredits?: number;
    includeHistory?: boolean;
  }): Promise<
    | { ok: true; investigation: InvestigationRecord }
    | {
        ok: false;
        status: number;
        code: string;
        message: string;
        details?: unknown;
      }
  > {
    const validated = await validateTarget(input.target, this.dnsLookup);
    if (!validated.ok) {
      if (validated.code === "NEEDS_CONFIRMATION") {
        const searchRes = await this.executor.executeSpec(
          sdGoogleSearchLightSpec,
          { query: input.target, country: "in", domain: "google.co.in" },
          {},
        );
        const candidates: Array<{ domain: string; title: string; url: string }> = [];
        const seenDomains = new Set<string>();
        if (searchRes.ok) {
          for (const item of searchRes.data.organic_results) {
            const dom = extractRegistrableDomain(item.link);
            if (dom && !seenDomains.has(dom)) {
              seenDomains.add(dom);
              candidates.push({ domain: dom, title: item.title, url: item.link });
            }
            if (candidates.length >= 5) break;
          }
        }
        return {
          ok: false,
          status: 409,
          code: validated.code,
          message: validated.message,
          details: { candidates },
        };
      }
      return {
        ok: false,
        status: 400,
        code: validated.code,
        message: validated.message,
      };
    }

    const company = await this.store.upsertCompany(validated.registrableDomain);
    if (this.activeCompanyIds.has(company.id)) {
      return {
        ok: false,
        status: 409,
        code: "INVESTIGATION_IN_PROGRESS",
        message: `An investigation for ${company.domain} is already running`,
      };
    }
    if (this.activeCount >= MAX_CONCURRENT_INVESTIGATIONS) {
      return {
        ok: false,
        status: 429,
        code: "CONCURRENCY_LIMIT",
        message: "Maximum concurrent investigations (2) reached; try again shortly",
      };
    }

    const env = loadEnv();
    const inv = await this.store.createInvestigation({
      companyId: company.id,
      budgetCredits: input.budgetCredits ?? env.DEFAULT_BUDGET_CREDITS,
      includeHistory: input.includeHistory ?? false,
    });

    this.activeCompanyIds.add(company.id);
    this.activeCount += 1;

    queueMicrotask(() => {
      void this.run(inv.id, company.id, company.domain, validated.homepageUrl);
    });

    return { ok: true, investigation: inv };
  }

  cancel(investigationId: string): void {
    this.cancelledIds.add(investigationId);
  }

  private async log(
    investigationId: string,
    stage: string,
    level: string,
    message: string,
    data?: unknown,
  ) {
    await this.store.addLog({
      investigationId,
      stage,
      level,
      message,
      data,
    });
    this.emit(investigationId, "log", { stage, level, message, data });
  }

  private async setStage(investigationId: string, stage: string) {
    await this.store.updateInvestigation(investigationId, { stage });
    this.emit(investigationId, "stage", { stage });
  }

  private async run(
    investigationId: string,
    companyId: string,
    companyDomain: string,
    homepageUrl: string,
  ): Promise<void> {
    const startMs = Date.now();
    const invData = await this.store.getInvestigation(investigationId);
    const budget = new SessionBudget(
      invData?.investigation.budgetCredits ?? 150,
    );
    const includeHistory = invData?.investigation.includeHistory ?? false;
    let partial = false;
    let partialReason: string | undefined;

    const isStopped = () =>
      this.cancelledIds.has(investigationId) ||
      Date.now() - startMs >= WALL_TIME_LIMIT_MS;

    try {
      await this.store.updateInvestigation(investigationId, {
        status: "RUNNING",
        startedAt: new Date().toISOString(),
      });

      // Stage 1: FETCHING_LIVE
      await this.setStage(investigationId, "FETCHING_LIVE");

      const escalationLevels: Array<{ dynamic: boolean; premium?: boolean }> = [
        { dynamic: false },
        { dynamic: true },
        { dynamic: true, premium: true },
      ];

      let workingLevel: { dynamic: boolean; premium?: boolean } = {
        dynamic: false,
      };
      let homepageHtml: string | undefined;
      let homepageArtifactId: string | undefined;
      let homepageSnapshotId: string | undefined;
      let homepageFailure = "Homepage fetch failed";

      for (const level of escalationLevels) {
        if (isStopped()) break;
        const res = await this.executor.executeSpec(
          sdWebScrapeSpec,
          { url: homepageUrl, ...level },
          { investigationId, budget },
        );
        this.emit(investigationId, "api", {
          api: sdWebScrapeSpec.id,
          url: homepageUrl,
          ok: res.ok,
          credits: res.meta?.credits ?? 0,
          cacheHit: res.meta?.cacheHit ?? false,
        });

        if (!res.ok) {
          homepageFailure = `${res.error.code}: ${res.error.message}`;
          if (res.error.code === "BUDGET_EXCEEDED" || res.error.code === "ADAPTER_DISABLED") {
            partial = true;
            partialReason = homepageFailure;
            break;
          }
          continue;
        }

        const html = res.data;
        if (!isBotChallengeHtml(html)) {
          workingLevel = level;
          homepageHtml = html;
          const artMeta = storeHtmlArtifact(html, this.artifactDir);
          const art = await this.store.createArtifact({
            apiRequestId: res.meta.apiRequestId,
            sourceType: "SCRAPE_LIVE",
            sourceUrl: homepageUrl,
            capturedAt: new Date(),
            ...artMeta,
          });
          homepageArtifactId = art.id;
          const snap = await this.store.createSnapshot({
            companyId,
            investigationId,
            pageType: "HOMEPAGE",
            url: homepageUrl,
            capturedAt: new Date(),
            isArchived: false,
            fetchOk: true,
            htmlArtifactId: art.id,
          });
          homepageSnapshotId = snap.id;
          break;
        }
        homepageFailure = "HTML < 5KB or matched bot-challenge heuristics";
      }

      const fetchedPages: Array<{
        snapshotId: string;
        artifactId: string;
        pageType: VendorGraphPageType;
        url: string;
        html: string;
        capturedAt: Date;
      }> = [];

      if (homepageHtml && homepageArtifactId && homepageSnapshotId) {
        fetchedPages.push({
          snapshotId: homepageSnapshotId,
          artifactId: homepageArtifactId,
          pageType: "HOMEPAGE",
          url: homepageUrl,
          html: homepageHtml,
          capturedAt: new Date(),
        });

        // Homepage screenshot
        if (!isStopped()) {
          const shotRes = await this.executor.executeSpec(
            sdScreenshotSpec,
            {
              url: homepageUrl,
              fullPage: false,
              width: 1366,
              height: 900,
              wait_until: "networkidle",
              format: "png",
            },
            { investigationId, budget },
          );
          this.emit(investigationId, "api", {
            api: sdScreenshotSpec.id,
            url: homepageUrl,
            ok: shotRes.ok,
            credits: shotRes.meta?.credits ?? 0,
          });
          if (shotRes.ok) {
            const shotMeta = storeBinaryArtifact(
              shotRes.data,
              "image/png",
              "png",
              this.artifactDir,
            );
            const shotArt = await this.store.createArtifact({
              apiRequestId: shotRes.meta.apiRequestId,
              sourceType: "SCREENSHOT",
              sourceUrl: homepageUrl,
              capturedAt: new Date(),
              ...shotMeta,
            });
            await this.store.updateSnapshotScreenshot(
              homepageSnapshotId,
              shotArt.id,
            );
          } else {
            partial = true;
            await this.log(
              investigationId,
              "FETCHING_LIVE",
              "warn",
              `Homepage screenshot skipped/failed: ${shotRes.error.message}`,
            );
          }
        }

        // Pick up to 4 key pages
        const keyPages = pickKeyPages(homepageHtml, homepageUrl, companyDomain, 4);
        for (const page of keyPages) {
          if (isStopped()) {
            partial = true;
            break;
          }
          const pageRes = await this.executor.executeSpec(
            sdWebScrapeSpec,
            { url: page.url, ...workingLevel },
            { investigationId, budget },
          );
          this.emit(investigationId, "api", {
            api: sdWebScrapeSpec.id,
            url: page.url,
            ok: pageRes.ok,
            credits: pageRes.meta?.credits ?? 0,
          });
          if (pageRes.ok) {
            const artMeta = storeHtmlArtifact(pageRes.data, this.artifactDir);
            const art = await this.store.createArtifact({
              apiRequestId: pageRes.meta.apiRequestId,
              sourceType: "SCRAPE_LIVE",
              sourceUrl: page.url,
              capturedAt: new Date(),
              ...artMeta,
            });
            const snap = await this.store.createSnapshot({
              companyId,
              investigationId,
              pageType: page.pageType,
              url: page.url,
              capturedAt: new Date(),
              isArchived: false,
              fetchOk: true,
              htmlArtifactId: art.id,
            });
            fetchedPages.push({
              snapshotId: snap.id,
              artifactId: art.id,
              pageType: page.pageType,
              url: page.url,
              html: pageRes.data,
              capturedAt: new Date(),
            });
          } else {
            partial = true;
            await this.store.createSnapshot({
              companyId,
              investigationId,
              pageType: page.pageType,
              url: page.url,
              capturedAt: new Date(),
              isArchived: false,
              fetchOk: false,
              failureReason: `${pageRes.error.code}: ${pageRes.error.message}`,
            });
          }
        }
      } else {
        await this.store.createSnapshot({
          companyId,
          investigationId,
          pageType: "HOMEPAGE",
          url: homepageUrl,
          capturedAt: new Date(),
          isArchived: false,
          fetchOk: false,
          failureReason: homepageFailure,
        });
        await this.log(
          investigationId,
          "FETCHING_LIVE",
          "error",
          `Homepage failed: ${homepageFailure}`,
        );
        await this.store.updateInvestigation(investigationId, {
          status: "FAILED",
          creditsUsed: budget.used(),
          error: homepageFailure,
          finishedAt: new Date().toISOString(),
        });
        this.emit(investigationId, "done", {
          status: "FAILED",
          creditsUsed: budget.used(),
          error: homepageFailure,
        });
        return;
      }

      // Stage 2: EXTRACTING (HTML + DNS)
      await this.setStage(investigationId, "EXTRACTING");
      const catalogueDomains = getCatalogDomainSet();

      // DNS observations (TXT, MX, CNAME for apex and www)
      const dnsAdapter = new DnsAdapter();
      const dnsRes = await dnsAdapter.execute({ domain: companyDomain });
      if (dnsRes.ok && dnsRes.data.records.length > 0) {
        if (homepageSnapshotId) {
          await this.store.createObservations(
            homepageSnapshotId,
            dnsRes.data.records.map((r) => ({
              registrableDomain:
                extractRegistrableDomain(r.value) ?? companyDomain,
              rawUrl: `dns://${r.host}/${r.type}`,
              tag: "dns",
              attribute: r.type,
              context: r.value.slice(0, 300),
              isFirstParty: false,
            })),
          );
        }

        for (const rec of dnsRes.data.records) {
          const recDom = extractRegistrableDomain(rec.value);
          if (!recDom || recDom === companyDomain) continue;
          const catMatch = matchCatalogDomain(recDom);
          if (!catMatch) continue;
          const prov = await this.store.upsertProvider({
            name: catMatch.provider,
            category: catMatch.category,
            website: catMatch.website,
            identifiedBy: "CATALOG",
            registrableDomain: recDom,
          });
          await this.store.upsertRelationshipWithEvidence({
            companyId,
            providerId: prov.id,
            class: "OBSERVED_DNS",
            confidence: computeRelationshipConfidence({
              relationshipClass: "OBSERVED_DNS",
              identifiedBy: "CATALOG",
            }),
            explanation: `${catMatch.provider} was observed in ${rec.type} DNS record for ${rec.host}.`,
            firstSeenAt: new Date(),
            lastSeenAt: new Date(),
            evidences: [
              {
                sourceType: "DNS",
                sourceUrl: `dns://${rec.host}`,
                excerpt: `${rec.type} ${rec.value}`.slice(0, 600),
                observedAt: new Date(),
                method: `DNS ${rec.type} on ${rec.host}`,
              },
            ],
          });
        }
      }
      const allObsByDomain = new Map<
        string,
        Array<{
          obsId: string;
          obs: ExtractedObservation;
          artifactId: string;
          pageUrl: string;
          pageType: VendorGraphPageType;
          capturedAt: Date;
        }>
      >();

      for (const page of fetchedPages) {
        const extracted = extractObservationsFromHtml({
          html: page.html,
          pageUrl: page.url,
          companyDomain,
          catalogueDomains,
        });
        const stored = await this.store.createObservations(
          page.snapshotId,
          extracted,
        );
        for (let i = 0; i < extracted.length; i++) {
          const item = extracted[i]!;
          const obsRow = stored[i]!;
          if (item.isFirstParty) continue;
          const list = allObsByDomain.get(item.registrableDomain) ?? [];
          list.push({
            obsId: obsRow.id,
            obs: item,
            artifactId: page.artifactId,
            pageUrl: page.url,
            pageType: page.pageType,
            capturedAt: page.capturedAt,
          });
          allObsByDomain.set(item.registrableDomain, list);
        }
      }

      await this.log(
        investigationId,
        "EXTRACTING",
        "info",
        `Extracted third-party observations for ${allObsByDomain.size} unique domain(s) across ${fetchedPages.length} page(s)`,
      );

      // Stage 3: CLASSIFYING (catalogue + batched LLM for unknowns) & Stage 4: GRAPHING
      await this.setStage(investigationId, "CLASSIFYING");

      const unknownInputs: UnknownDomainInput[] = [];
      const unknownDomainById = new Map<string, string>();
      let idx = 0;
      for (const [domain, items] of allObsByDomain.entries()) {
        if (!matchCatalogDomain(domain)) {
          const domainId = `dom_${++idx}`;
          unknownDomainById.set(domainId, domain);
          unknownInputs.push({
            domainId,
            registrableDomain: domain,
            sampleUrls: [...new Set(items.map((i) => i.obs.rawUrl))].slice(0, 3),
            tags: items.map((i) => i.obs.tag),
            contextSnippets: items
              .map((i) => i.obs.context)
              .filter(Boolean)
              .slice(0, 2),
          });
        }
      }

      const llmAcceptedByDomain = new Map<
        string,
        {
          providerName: string;
          category: ReturnType<typeof matchCatalogDomain> extends infer _
            ? import("../catalog/matcher.js").CatalogProviderCategory
            : never;
          confidence: number;
          isFirstParty: boolean;
        }
      >();

      if (unknownInputs.length > 0) {
        const llmRes = await classifyUnknownDomains(
          companyDomain,
          unknownInputs,
          this.llm,
        );
        if (!llmRes.ok) {
          partial = true;
          await this.log(
            investigationId,
            "CLASSIFYING",
            "warn",
            `LLM classification skipped/failed (${llmRes.errorCode}): ${llmRes.errorMessage}`,
          );
        } else {
          for (const item of llmRes.report.accepted) {
            const dom = unknownDomainById.get(item.domainId);
            if (dom) {
              llmAcceptedByDomain.set(dom, {
                providerName: item.providerName,
                category: item.category,
                confidence: item.confidence,
                isFirstParty: item.isFirstParty,
              });
            }
          }
          await this.log(
            investigationId,
            "CLASSIFYING",
            "info",
            `LLM classified ${unknownInputs.length} domain(s): ${llmRes.report.accepted.length} accepted, ${llmRes.report.rejected.length} rejected, ${llmRes.report.candidateDomainIds.length} left CANDIDATE`,
          );

          // Stage 3b: ENRICHING (up to 5 low-confidence < 0.6 LLM items via Google Light Search)
          const lowConf = llmRes.report.accepted
            .filter((a) => a.confidence < 0.6)
            .slice(0, 5);
          if (lowConf.length > 0 && !isStopped()) {
            await this.setStage(investigationId, "ENRICHING");
            const enrichedInputs: UnknownDomainInput[] = [];
            for (const item of lowConf) {
              const dom = unknownDomainById.get(item.domainId);
              if (!dom || isStopped()) break;
              const searchRes = await this.executor.executeSpec(
                sdGoogleSearchLightSpec,
                {
                  query: `"${dom}"`,
                  country: "in",
                  domain: "google.co.in",
                },
                { investigationId, budget },
              );
              this.emit(investigationId, "api", {
                api: sdGoogleSearchLightSpec.id,
                query: dom,
                ok: searchRes.ok,
                credits: searchRes.meta?.credits ?? 0,
              });
              if (searchRes.ok) {
                const top = searchRes.data.organic_results.slice(0, 3);
                enrichedInputs.push({
                  domainId: item.domainId,
                  registrableDomain: dom,
                  sampleUrls: top.map((r) => r.link),
                  tags: ["google-search"],
                  contextSnippets: top.map(
                    (r) => `${r.title} - ${r.snippet ?? ""}`.slice(0, 200),
                  ),
                });
              } else {
                partial = true;
              }
            }
            if (enrichedInputs.length > 0) {
              const secondPass = await classifyUnknownDomains(
                companyDomain,
                enrichedInputs,
                this.llm,
              );
              if (secondPass.ok) {
                for (const upd of secondPass.report.accepted) {
                  const dom = unknownDomainById.get(upd.domainId);
                  if (dom) {
                    llmAcceptedByDomain.set(dom, {
                      providerName: upd.providerName,
                      category: upd.category,
                      confidence: upd.confidence,
                      isFirstParty: upd.isFirstParty,
                    });
                  }
                }
              }
            }
          }
        }
      }

      await this.setStage(investigationId, "GRAPHING");

      for (const [domain, items] of allObsByDomain.entries()) {
        const match = matchCatalogDomain(domain);
        const llmMatch = llmAcceptedByDomain.get(domain);
        if (llmMatch?.isFirstParty) {
          continue;
        }

        const identifiedBy: "CATALOG" | "LLM" | "MANUAL" = match
          ? "CATALOG"
          : llmMatch
            ? "LLM"
            : "MANUAL";
        const relClass: VgRelationshipClass =
          match || llmMatch ? "OBSERVED_TECHNICAL" : "CANDIDATE";

        const provider = await this.store.upsertProvider({
          name: match
            ? match.provider
            : llmMatch
              ? llmMatch.providerName
              : domain,
          category: match
            ? match.category
            : llmMatch
              ? llmMatch.category
              : "OTHER",
          website: match?.website,
          identifiedBy,
          registrableDomain: domain,
        });

        const inlineOnly = items.every((i) => i.obs.tag === "inline-script");
        const confidence = computeRelationshipConfidence({
          relationshipClass: relClass,
          inlineScriptOnly: inlineOnly,
          identifiedBy,
          llmConfidence: llmMatch?.confidence,
        });

        const sample = items[0]!;
        const sampleMethod = `${sample.obs.tag}[${sample.obs.attribute}]`;
        const explanation = buildDeterministicExplanation({
          providerName: provider.name,
          relationshipClass: relClass,
          evidenceCount: items.length,
          sampleMethod,
          samplePageType: sample.pageType,
        });

        const rel = await this.store.upsertRelationshipWithEvidence({
          companyId,
          providerId: provider.id,
          class: relClass,
          confidence,
          explanation,
          firstSeenAt: sample.capturedAt,
          lastSeenAt: items[items.length - 1]!.capturedAt,
          evidences: items.map((it) => ({
            observationId: it.obsId,
            artifactId: it.artifactId,
            sourceType: "SCRAPE_LIVE",
            sourceUrl: it.pageUrl,
            excerpt: it.obs.context,
            observedAt: it.capturedAt,
            method: `${it.obs.tag}[${it.obs.attribute}] on ${it.pageType.toLowerCase()} page`,
          })),
        });

        this.emit(investigationId, "discovery", {
          provider: provider.name,
          category: provider.category,
          class: relClass,
          confidence: rel.confidence,
        });
      }

      // Stage 5: FETCHING_HISTORY (if includeHistory and budget) & Stage 6: DIFFING
      const diffSnapshots: SnapshotForDiff[] = fetchedPages.map((p) => {
        const provMap = new Map<string, SnapshotProviderPresence>();
        const extracted = extractObservationsFromHtml({
          html: p.html,
          pageUrl: p.url,
          companyDomain,
          catalogueDomains,
        });
        for (const item of extracted) {
          if (item.isFirstParty) continue;
          const m = matchCatalogDomain(item.registrableDomain);
          const pid = m ? m.provider : item.registrableDomain;
          const pname = m ? m.provider : item.registrableDomain;
          const pcat = m ? m.category : "OTHER";
          const existing = provMap.get(pid) ?? {
            providerId: pid,
            providerName: pname,
            category: pcat,
            hostnames: new Set<string>(),
          };
          try {
            existing.hostnames.add(new URL(item.rawUrl).hostname.toLowerCase());
          } catch {
            existing.hostnames.add(item.registrableDomain);
          }
          provMap.set(pid, existing);
        }
        return {
          id: p.snapshotId,
          pageType: p.pageType,
          capturedAt: p.capturedAt,
          fetchOk: true,
          providers: provMap,
        };
      });

      if (includeHistory && !isStopped()) {
        await this.setStage(investigationId, "FETCHING_HISTORY");
        const historyTargets = fetchedPages.filter(
          (p) => p.pageType === "HOMEPAGE" || p.pageType === "LOGIN",
        );

        for (const target of historyTargets) {
          if (isStopped()) {
            partial = true;
            break;
          }
          const cdxRes = await this.executor.executeSpec(
            waybackCdxSpec,
            { url: target.url, limit: 20 },
            { investigationId, budget },
          );
          this.emit(investigationId, "api", {
            api: waybackCdxSpec.id,
            url: target.url,
            ok: cdxRes.ok,
            credits: 0,
          });
          if (!cdxRes.ok) {
            partial = true;
            continue;
          }

          const chosen = pickNearestArchivedCaptures(cdxRes.data);
          for (const cap of chosen) {
            if (isStopped()) {
              partial = true;
              break;
            }
            const archRes = await this.executor.executeSpec(
              sdWebScrapeSpec,
              { url: cap.archiveUrl, dynamic: false },
              { investigationId, budget },
            );
            this.emit(investigationId, "api", {
              api: sdWebScrapeSpec.id,
              url: cap.archiveUrl,
              ok: archRes.ok,
              credits: archRes.meta?.credits ?? 0,
            });
            if (!archRes.ok) {
              partial = true;
              await this.store.createSnapshot({
                companyId,
                investigationId,
                pageType: target.pageType,
                url: cap.archiveUrl,
                capturedAt: cap.capturedAt,
                isArchived: true,
                fetchOk: false,
                failureReason: `${archRes.error.code}: ${archRes.error.message}`,
              });
              continue;
            }

            const artMeta = storeHtmlArtifact(archRes.data, this.artifactDir);
            const art = await this.store.createArtifact({
              apiRequestId: archRes.meta.apiRequestId,
              sourceType: "SCRAPE_ARCHIVED",
              sourceUrl: cap.archiveUrl,
              capturedAt: cap.capturedAt,
              ...artMeta,
            });
            const snap = await this.store.createSnapshot({
              companyId,
              investigationId,
              pageType: target.pageType,
              url: cap.archiveUrl,
              capturedAt: cap.capturedAt,
              isArchived: true,
              fetchOk: true,
              htmlArtifactId: art.id,
            });
            const archObs = extractObservationsFromHtml({
              html: archRes.data,
              pageUrl: target.url,
              companyDomain,
              catalogueDomains,
            });
            await this.store.createObservations(snap.id, archObs);

            const provMap = new Map<string, SnapshotProviderPresence>();
            for (const item of archObs) {
              if (item.isFirstParty) continue;
              const m = matchCatalogDomain(item.registrableDomain);
              const pid = m ? m.provider : item.registrableDomain;
              const pname = m ? m.provider : item.registrableDomain;
              const pcat = m ? m.category : "OTHER";
              const existing = provMap.get(pid) ?? {
                providerId: pid,
                providerName: pname,
                category: pcat,
                hostnames: new Set<string>(),
              };
              try {
                existing.hostnames.add(
                  new URL(item.rawUrl).hostname.toLowerCase(),
                );
              } catch {
                existing.hostnames.add(item.registrableDomain);
              }
              provMap.set(pid, existing);
            }
            diffSnapshots.push({
              id: snap.id,
              pageType: target.pageType,
              capturedAt: cap.capturedAt,
              fetchOk: true,
              providers: provMap,
            });
          }
        }
      }

      if (diffSnapshots.length >= 2) {
        await this.setStage(investigationId, "DIFFING");
        const diffs = computeSnapshotDiffs(diffSnapshots);
        const migrations = detectPossibleMigrations(diffs);
        const eventsToSave: Array<{
          providerId: string;
          type: "ADDED" | "REMOVED" | "CHANGED" | "POSSIBLE_MIGRATION";
          pageType: VendorGraphPageType;
          fromSnapshotId: string;
          toSnapshotId: string;
          hypothesis?: string;
          confidence?: number;
          detectedAt: Date;
        }> = [];

        for (const d of diffs) {
          const prov = await this.store.upsertProvider({
            name: d.providerName,
            category: d.category as import("../catalog/matcher.js").CatalogProviderCategory,
            identifiedBy: "CATALOG",
            registrableDomain: d.providerId.toLowerCase(),
          });
          eventsToSave.push({
            providerId: prov.id,
            type: d.type,
            pageType: d.pageType,
            fromSnapshotId: d.fromSnapshotId,
            toSnapshotId: d.toSnapshotId,
            detectedAt: d.detectedAt,
          });
        }

        for (const m of migrations) {
          const toProv = await this.store.upsertProvider({
            name: m.toProviderName,
            category: m.category as import("../catalog/matcher.js").CatalogProviderCategory,
            identifiedBy: "CATALOG",
            registrableDomain: m.toProviderId.toLowerCase(),
          });
          eventsToSave.push({
            providerId: toProv.id,
            type: "POSSIBLE_MIGRATION",
            pageType: m.pageType,
            fromSnapshotId: m.fromSnapshotId,
            toSnapshotId: m.toSnapshotId,
            hypothesis: m.hypothesis,
            confidence: m.confidence,
            detectedAt: m.detectedAt,
          });
          await this.store.upsertRelationshipWithEvidence({
            companyId,
            providerId: toProv.id,
            class: "INFERRED",
            confidence: m.confidence,
            explanation: m.hypothesis,
            firstSeenAt: m.detectedAt,
            lastSeenAt: m.detectedAt,
            evidences: [],
          });
        }

        if (eventsToSave.length > 0) {
          await this.store.createChangeEvents(companyId, eventsToSave);
        }

        // Corroboration (Google News v2 for up to 3 ADDED/REMOVED providers)
        const corrTargets = diffs
          .filter((d) => d.type === "ADDED" || d.type === "REMOVED")
          .slice(0, 3);
        const corroboratedProviders = new Set<string>();
        for (const targetDiff of corrTargets) {
          if (isStopped()) break;
          const newsRes = await this.executor.executeSpec(
            sdGoogleNewsV2Spec,
            {
              query: `"${companyDomain}" "${targetDiff.providerName}" when:1y`,
              country: "in",
            },
            { investigationId, budget },
          );
          this.emit(investigationId, "api", {
            api: sdGoogleNewsV2Spec.id,
            provider: targetDiff.providerName,
            ok: newsRes.ok,
            credits: newsRes.meta?.credits ?? 0,
          });
          if (!newsRes.ok) {
            partial = true;
            continue;
          }
          const records = sdGoogleNewsV2Spec.normalize(newsRes.data, {
            registryId: sdGoogleNewsV2Spec.id,
            retrievedAt: new Date(),
          });
          const companyToken = companyDomain.split(".")[0]?.toLowerCase() ?? companyDomain;
          const provToken = targetDiff.providerName.toLowerCase();
          const matchingArticles = records.filter((rec) => {
            const title = (rec.title ?? "").toLowerCase();
            return title.includes(companyToken) && title.includes(provToken);
          });
          if (matchingArticles.length > 0) {
            corroboratedProviders.add(targetDiff.providerName);
            const prov = await this.store.upsertProvider({
              name: targetDiff.providerName,
              category: targetDiff.category as import("../catalog/matcher.js").CatalogProviderCategory,
              identifiedBy: "CATALOG",
              registrableDomain: targetDiff.providerId.toLowerCase(),
            });
            await this.store.upsertRelationshipWithEvidence({
              companyId,
              providerId: prov.id,
              class: "REPORTED",
              confidence: computeRelationshipConfidence({
                relationshipClass: "REPORTED",
                identifiedBy: "CATALOG",
              }),
              explanation: `${targetDiff.providerName} was corroborated in ${matchingArticles.length} news article(s).`,
              firstSeenAt: new Date(),
              lastSeenAt: new Date(),
              evidences: matchingArticles.slice(0, 3).map((art) => ({
                sourceType: "GOOGLE_NEWS",
                sourceUrl: art.url ?? "https://news.google.com",
                excerpt: (art.title ?? "").slice(0, 600),
                observedAt: art.publishedAt ? new Date(art.publishedAt) : new Date(),
                method: "Google News v2 corroboration",
              })),
            });
          }
        }

        // Raise migration confidence to 0.6 when new provider is corroborated
        for (const m of migrations) {
          if (corroboratedProviders.has(m.toProviderName)) {
            const toProv = await this.store.upsertProvider({
              name: m.toProviderName,
              category: m.category as import("../catalog/matcher.js").CatalogProviderCategory,
              identifiedBy: "CATALOG",
              registrableDomain: m.toProviderId.toLowerCase(),
            });
            await this.store.upsertRelationshipWithEvidence({
              companyId,
              providerId: toProv.id,
              class: "INFERRED",
              confidence: 0.6,
              explanation: `${m.hypothesis} (corroborated by news).`,
              firstSeenAt: m.detectedAt,
              lastSeenAt: m.detectedAt,
              evidences: [],
            });
          }
        }
      }

      const finalStatus = this.cancelledIds.has(investigationId)
        ? "CANCELLED"
        : partial
          ? "PARTIAL"
          : "COMPLETED";

      await this.log(
        investigationId,
        finalStatus,
        "info",
        `Investigation finished (${finalStatus}) using ${budget.used()} credits`,
        { partialReason },
      );

      await this.store.updateInvestigation(investigationId, {
        status: finalStatus,
        stage: finalStatus,
        creditsUsed: budget.used(),
        finishedAt: new Date().toISOString(),
      });

      this.emit(investigationId, "done", {
        status: finalStatus,
        creditsUsed: budget.used(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.store.updateInvestigation(investigationId, {
        status: "FAILED",
        creditsUsed: budget.used(),
        error: message,
        finishedAt: new Date().toISOString(),
      });
      this.emit(investigationId, "done", { status: "FAILED", error: message });
    } finally {
      this.activeCompanyIds.delete(companyId);
      this.activeCount = Math.max(0, this.activeCount - 1);
      this.cancelledIds.delete(investigationId);
    }
  }
}
