import crypto from "node:crypto";
import { getPrisma } from "../../../db/prisma.js";
import type { CatalogProviderCategory } from "../catalog/matcher.js";
import type { VendorGraphPageType } from "../extract/page-picker.js";
import { computeBlastRadius } from "../graph/blast-radius.js";
import { computeCategoryConcentration } from "../graph/concentration.js";
import type { VgRelationshipClass } from "../graph/confidence.js";
import { computeSharedProviders } from "../graph/shared-providers.js";

export type VgInvestigationStatus =
  | "QUEUED"
  | "RUNNING"
  | "COMPLETED"
  | "PARTIAL"
  | "FAILED"
  | "CANCELLED";

export interface CompanyRecord {
  id: string;
  name: string;
  domain: string;
  createdAt: string;
}

export interface InvestigationRecord {
  id: string;
  companyId: string;
  status: VgInvestigationStatus;
  stage: string;
  budgetCredits: number;
  creditsUsed: number;
  includeHistory: boolean;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export interface InvestigationLogRecord {
  id: string;
  investigationId: string;
  stage: string;
  level: string;
  message: string;
  data: unknown;
  createdAt: string;
}

export interface SnapshotRecord {
  id: string;
  companyId: string;
  investigationId: string | null;
  pageType: VendorGraphPageType;
  url: string;
  capturedAt: string;
  isArchived: boolean;
  fetchOk: boolean;
  failureReason: string | null;
  htmlArtifactId: string | null;
  screenshotArtifactId: string | null;
}

export interface ObservationRecord {
  id: string;
  snapshotId: string;
  registrableDomain: string;
  rawUrl: string;
  tag: string;
  attribute: string;
  context: string;
  isFirstParty: boolean;
}

export interface RelationshipSummary {
  id: string;
  companyId: string;
  providerId: string;
  providerName: string;
  category: string;
  class: VgRelationshipClass;
  confidence: number;
  explanation: string;
  firstSeenAt: string;
  lastSeenAt: string;
  sampleEvidenceUrl?: string;
}

export interface RelationshipEvidenceReplay {
  relationship: {
    id: string;
    class: VgRelationshipClass;
    confidence: number;
    ruleUsed: string;
    explanation: string;
    providerName: string;
    category: string;
    companyDomain: string;
  };
  evidences: Array<{
    id: string;
    sourceUrl: string;
    capturedAt: string;
    isArchived: boolean;
    method: string;
    excerpt: string;
    screenshotArtifactId: string | null;
    artifactSha256: string | null;
    apiCall: {
      api: string;
      credits: number;
      durationMs: number;
    } | null;
  }>;
}

export interface ArtifactFileRecord {
  id: string;
  contentType: string;
  bytes: number;
  sha256: string;
  storagePath: string;
}

export interface ChangeEventRecord {
  id: string;
  companyId: string;
  providerId: string;
  providerName: string;
  type: "ADDED" | "REMOVED" | "CHANGED" | "POSSIBLE_MIGRATION";
  pageType: VendorGraphPageType;
  fromSnapshotId: string;
  toSnapshotId: string;
  hypothesis: string | null;
  confidence: number | null;
  detectedAt: string;
}

export interface VendorGraphStore {
  upsertCompany(domain: string, name?: string): Promise<CompanyRecord>;
  createInvestigation(input: {
    companyId: string;
    budgetCredits: number;
    includeHistory: boolean;
  }): Promise<InvestigationRecord>;
  listInvestigations(): Promise<InvestigationRecord[]>;
  getInvestigation(id: string): Promise<{
    investigation: InvestigationRecord;
    company: CompanyRecord;
    logs: InvestigationLogRecord[];
    snapshots: SnapshotRecord[];
    observationsCount: number;
    relationships: RelationshipSummary[];
  } | null>;
  updateInvestigation(
    id: string,
    patch: Partial<
      Pick<
        InvestigationRecord,
        "status" | "stage" | "creditsUsed" | "error" | "startedAt" | "finishedAt"
      >
    >,
  ): Promise<void>;
  addLog(input: {
    investigationId: string;
    stage: string;
    level: string;
    message: string;
    data?: unknown;
  }): Promise<InvestigationLogRecord>;
  createArtifact(input: {
    apiRequestId?: string;
    sourceType: "SCRAPE_LIVE" | "SCRAPE_ARCHIVED" | "SCREENSHOT";
    sourceUrl: string;
    capturedAt: Date;
    sha256: string;
    contentType: string;
    bytes: number;
    storagePath: string;
  }): Promise<{ id: string }>;
  createSnapshot(input: {
    companyId: string;
    investigationId: string;
    pageType: VendorGraphPageType;
    url: string;
    capturedAt: Date;
    isArchived: boolean;
    fetchOk: boolean;
    failureReason?: string;
    htmlArtifactId?: string;
    screenshotArtifactId?: string;
  }): Promise<SnapshotRecord>;
  updateSnapshotScreenshot(
    snapshotId: string,
    screenshotArtifactId: string,
  ): Promise<void>;
  createObservations(
    snapshotId: string,
    items: Array<{
      registrableDomain: string;
      rawUrl: string;
      tag: string;
      attribute: string;
      context: string;
      isFirstParty: boolean;
    }>,
  ): Promise<ObservationRecord[]>;
  upsertProvider(input: {
    name: string;
    category: CatalogProviderCategory;
    website?: string;
    identifiedBy: "CATALOG" | "LLM" | "MANUAL";
    registrableDomain: string;
  }): Promise<{ id: string; name: string; category: string }>;
  upsertRelationshipWithEvidence(input: {
    companyId: string;
    providerId: string;
    class: VgRelationshipClass;
    confidence: number;
    explanation: string;
    firstSeenAt: Date;
    lastSeenAt: Date;
    evidences: Array<{
      observationId?: string;
      artifactId?: string;
      apiRequestId?: string;
      sourceType:
        | "SCRAPE_LIVE"
        | "SCRAPE_ARCHIVED"
        | "SCREENSHOT"
        | "DNS"
        | "GOOGLE_NEWS";
      sourceUrl: string;
      excerpt: string;
      observedAt: Date;
      method: string;
    }>;
  }): Promise<RelationshipSummary>;
  getRelationshipEvidence(
    relationshipId: string,
  ): Promise<RelationshipEvidenceReplay | null>;
  getArtifact(artifactId: string): Promise<ArtifactFileRecord | null>;
  listCompanySnapshots(companyId: string): Promise<SnapshotRecord[] | null>;
  listCompanyChanges(companyId: string): Promise<ChangeEventRecord[] | null>;
  createChangeEvents(
    companyId: string,
    events: Array<{
      providerId: string;
      type: "ADDED" | "REMOVED" | "CHANGED" | "POSSIBLE_MIGRATION";
      pageType: VendorGraphPageType;
      fromSnapshotId: string;
      toSnapshotId: string;
      hypothesis?: string;
      confidence?: number;
      detectedAt: Date;
    }>,
  ): Promise<void>;
  listCompanies(): Promise<
    Array<CompanyRecord & { relationshipCount: number; snapshotCount: number }>
  >;
  getCompanyDependencyDna(companyId: string): Promise<{
    company: CompanyRecord;
    relationships: RelationshipSummary[];
  } | null>;
  listProviders(): Promise<
    Array<{ id: string; name: string; category: string; website: string | null }>
  >;
  getProviderBlastRadius(
    providerId: string,
    window?: { from?: Date; to?: Date },
  ): Promise<import("../graph/blast-radius.js").BlastRadiusResult | null>;
  getGraphData(filters: {
    minClass?: string;
    category?: string;
    company?: string;
  }): Promise<{
    nodes: Array<{ id: string; type: "company" | "provider"; label: string; category?: string }>;
    edges: Array<{ id: string; source: string; target: string; class: string; confidence: number }>;
  }>;
  searchEvidence(filters: {
    q?: string;
    class?: string;
    company?: string;
    provider?: string;
    from?: Date;
    to?: Date;
  }): Promise<
    Array<{
      id: string;
      companyDomain: string;
      providerName: string;
      class: string;
      sourceUrl: string;
      excerpt: string;
      method: string;
      observedAt: string;
    }>
  >;
  getStats(): Promise<{
    companiesCount: number;
    providersCount: number;
    relationshipsCount: number;
    verifiedCount: number;
    recentChangesCount: number;
    sharedProviders: import("../graph/shared-providers.js").SharedProviderSummary[];
    concentration: import("../graph/concentration.js").CategoryConcentration[];
    recentChanges: ChangeEventRecord[];
  }>;
}

export class MemoryVendorGraphStore implements VendorGraphStore {
  private readonly companies = new Map<string, CompanyRecord>();
  private readonly investigations = new Map<string, InvestigationRecord>();
  private readonly logs = new Map<string, InvestigationLogRecord[]>();
  private readonly snapshots = new Map<string, SnapshotRecord[]>();
  private readonly observations = new Map<string, ObservationRecord[]>();
  private readonly providers = new Map<
    string,
    { id: string; name: string; category: string }
  >();
  private readonly artifacts = new Map<string, ArtifactFileRecord>();
  private readonly relationships = new Map<string, RelationshipSummary>();
  private readonly relationshipEvidences = new Map<
    string,
    RelationshipEvidenceReplay["evidences"]
  >();
  private readonly changeEvents = new Map<string, ChangeEventRecord[]>();

  async upsertCompany(domain: string, name?: string): Promise<CompanyRecord> {
    const norm = domain.toLowerCase();
    for (const c of this.companies.values()) {
      if (c.domain === norm) return c;
    }
    const rec: CompanyRecord = {
      id: `comp_${crypto.randomUUID().slice(0, 10)}`,
      name: name ?? norm,
      domain: norm,
      createdAt: new Date().toISOString(),
    };
    this.companies.set(rec.id, rec);
    return rec;
  }

  async createInvestigation(input: {
    companyId: string;
    budgetCredits: number;
    includeHistory: boolean;
  }): Promise<InvestigationRecord> {
    const rec: InvestigationRecord = {
      id: `inv_${crypto.randomUUID().slice(0, 10)}`,
      companyId: input.companyId,
      status: "QUEUED",
      stage: "QUEUED",
      budgetCredits: input.budgetCredits,
      creditsUsed: 0,
      includeHistory: input.includeHistory,
      error: null,
      startedAt: null,
      finishedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.investigations.set(rec.id, rec);
    this.logs.set(rec.id, []);
    this.snapshots.set(rec.id, []);
    return rec;
  }

  async listInvestigations(): Promise<InvestigationRecord[]> {
    return [...this.investigations.values()].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }

  async getInvestigation(id: string) {
    const inv = this.investigations.get(id);
    if (!inv) return null;
    const company = this.companies.get(inv.companyId)!;
    const snaps = this.snapshots.get(id) ?? [];
    let obsCount = 0;
    for (const s of snaps) {
      obsCount += (this.observations.get(s.id) ?? []).length;
    }
    const rels = [...this.relationships.values()].filter(
      (r) => r.companyId === inv.companyId,
    );
    return {
      investigation: inv,
      company,
      logs: this.logs.get(id) ?? [],
      snapshots: snaps,
      observationsCount: obsCount,
      relationships: rels,
    };
  }

  async updateInvestigation(
    id: string,
    patch: Partial<
      Pick<
        InvestigationRecord,
        "status" | "stage" | "creditsUsed" | "error" | "startedAt" | "finishedAt"
      >
    >,
  ): Promise<void> {
    const cur = this.investigations.get(id);
    if (!cur) return;
    this.investigations.set(id, { ...cur, ...patch });
  }

  async addLog(input: {
    investigationId: string;
    stage: string;
    level: string;
    message: string;
    data?: unknown;
  }): Promise<InvestigationLogRecord> {
    const rec: InvestigationLogRecord = {
      id: `log_${crypto.randomUUID().slice(0, 10)}`,
      investigationId: input.investigationId,
      stage: input.stage,
      level: input.level,
      message: input.message,
      data: input.data ?? null,
      createdAt: new Date().toISOString(),
    };
    const arr = this.logs.get(input.investigationId) ?? [];
    arr.push(rec);
    this.logs.set(input.investigationId, arr);
    return rec;
  }

  async createArtifact(input: {
    apiRequestId?: string;
    sourceType: "SCRAPE_LIVE" | "SCRAPE_ARCHIVED" | "SCREENSHOT";
    sourceUrl: string;
    capturedAt: Date;
    sha256: string;
    contentType: string;
    bytes: number;
    storagePath: string;
  }): Promise<{ id: string }> {
    const id = `art_${crypto.randomUUID().slice(0, 10)}`;
    this.artifacts.set(id, {
      id,
      contentType: input.contentType,
      bytes: input.bytes,
      sha256: input.sha256,
      storagePath: input.storagePath,
    });
    return { id };
  }

  async createSnapshot(input: {
    companyId: string;
    investigationId: string;
    pageType: VendorGraphPageType;
    url: string;
    capturedAt: Date;
    isArchived: boolean;
    fetchOk: boolean;
    failureReason?: string;
    htmlArtifactId?: string;
    screenshotArtifactId?: string;
  }): Promise<SnapshotRecord> {
    const rec: SnapshotRecord = {
      id: `snap_${crypto.randomUUID().slice(0, 10)}`,
      companyId: input.companyId,
      investigationId: input.investigationId,
      pageType: input.pageType,
      url: input.url,
      capturedAt: input.capturedAt.toISOString(),
      isArchived: input.isArchived,
      fetchOk: input.fetchOk,
      failureReason: input.failureReason ?? null,
      htmlArtifactId: input.htmlArtifactId ?? null,
      screenshotArtifactId: input.screenshotArtifactId ?? null,
    };
    const arr = this.snapshots.get(input.investigationId) ?? [];
    arr.push(rec);
    this.snapshots.set(input.investigationId, arr);
    return rec;
  }

  async updateSnapshotScreenshot(
    snapshotId: string,
    screenshotArtifactId: string,
  ): Promise<void> {
    for (const snaps of this.snapshots.values()) {
      const found = snaps.find((s) => s.id === snapshotId);
      if (found) {
        found.screenshotArtifactId = screenshotArtifactId;
      }
    }
  }

  async createObservations(
    snapshotId: string,
    items: Array<{
      registrableDomain: string;
      rawUrl: string;
      tag: string;
      attribute: string;
      context: string;
      isFirstParty: boolean;
    }>,
  ): Promise<ObservationRecord[]> {
    const created = items.map((item) => ({
      id: `obs_${crypto.randomUUID().slice(0, 10)}`,
      snapshotId,
      ...item,
    }));
    const existing = this.observations.get(snapshotId) ?? [];
    existing.push(...created);
    this.observations.set(snapshotId, existing);
    return created;
  }

  async upsertProvider(input: {
    name: string;
    category: CatalogProviderCategory;
    website?: string;
    identifiedBy: "CATALOG" | "LLM" | "MANUAL";
    registrableDomain: string;
  }) {
    const existing = this.providers.get(input.name);
    if (existing) return existing;
    const rec = {
      id: `prov_${crypto.randomUUID().slice(0, 10)}`,
      name: input.name,
      category: input.category,
    };
    this.providers.set(input.name, rec);
    return rec;
  }

  async upsertRelationshipWithEvidence(input: {
    companyId: string;
    providerId: string;
    class: VgRelationshipClass;
    confidence: number;
    explanation: string;
    firstSeenAt: Date;
    lastSeenAt: Date;
    evidences: Array<{
      observationId?: string;
      artifactId?: string;
      apiRequestId?: string;
      sourceType:
        | "SCRAPE_LIVE"
        | "SCRAPE_ARCHIVED"
        | "SCREENSHOT"
        | "DNS"
        | "GOOGLE_NEWS";
      sourceUrl: string;
      excerpt: string;
      observedAt: Date;
      method: string;
    }>;
  }): Promise<RelationshipSummary> {
    const key = `${input.companyId}:${input.providerId}:${input.class}`;
    const prov = [...this.providers.values()].find(
      (p) => p.id === input.providerId,
    );
    const summary: RelationshipSummary = {
      id:
        this.relationships.get(key)?.id ??
        `rel_${crypto.randomUUID().slice(0, 10)}`,
      companyId: input.companyId,
      providerId: input.providerId,
      providerName: prov?.name ?? input.providerId,
      category: prov?.category ?? "OTHER",
      class: input.class,
      confidence: input.confidence,
      explanation: input.explanation,
      firstSeenAt: input.firstSeenAt.toISOString(),
      lastSeenAt: input.lastSeenAt.toISOString(),
      sampleEvidenceUrl: input.evidences[0]?.sourceUrl,
    };
    this.relationships.set(key, summary);
    this.relationshipEvidences.set(
      summary.id,
      input.evidences.map((ev, idx) => {
        const art = ev.artifactId ? this.artifacts.get(ev.artifactId) : undefined;
        return {
          id: `ev_${idx + 1}_${summary.id}`,
          sourceUrl: ev.sourceUrl,
          capturedAt: ev.observedAt.toISOString(),
          isArchived: ev.sourceType === "SCRAPE_ARCHIVED",
          method: ev.method,
          excerpt: ev.excerpt,
          screenshotArtifactId: null,
          artifactSha256: art?.sha256 ?? null,
          apiCall: null,
        };
      }),
    );
    return summary;
  }

  async getRelationshipEvidence(
    relationshipId: string,
  ): Promise<RelationshipEvidenceReplay | null> {
    const rel = [...this.relationships.values()].find(
      (r) => r.id === relationshipId,
    );
    if (!rel) return null;
    const company = this.companies.get(rel.companyId);
    return {
      relationship: {
        id: rel.id,
        class: rel.class,
        confidence: rel.confidence,
        ruleUsed: `${rel.class} deterministic rule`,
        explanation: rel.explanation,
        providerName: rel.providerName,
        category: rel.category,
        companyDomain: company?.domain ?? rel.companyId,
      },
      evidences: this.relationshipEvidences.get(rel.id) ?? [],
    };
  }

  async getArtifact(artifactId: string): Promise<ArtifactFileRecord | null> {
    return this.artifacts.get(artifactId) ?? null;
  }

  async listCompanySnapshots(
    companyId: string,
  ): Promise<SnapshotRecord[] | null> {
    if (!this.companies.has(companyId)) return null;
    const all: SnapshotRecord[] = [];
    for (const list of this.snapshots.values()) {
      for (const s of list) {
        if (s.companyId === companyId) all.push(s);
      }
    }
    return all.sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
  }

  async listCompanyChanges(
    companyId: string,
  ): Promise<ChangeEventRecord[] | null> {
    if (!this.companies.has(companyId)) return null;
    return this.changeEvents.get(companyId) ?? [];
  }

  async createChangeEvents(
    companyId: string,
    events: Array<{
      providerId: string;
      type: "ADDED" | "REMOVED" | "CHANGED" | "POSSIBLE_MIGRATION";
      pageType: VendorGraphPageType;
      fromSnapshotId: string;
      toSnapshotId: string;
      hypothesis?: string;
      confidence?: number;
      detectedAt: Date;
    }>,
  ): Promise<void> {
    const existing = this.changeEvents.get(companyId) ?? [];
    for (const ev of events) {
      const prov = [...this.providers.values()].find(
        (p) => p.id === ev.providerId,
      );
      existing.push({
        id: `chg_${crypto.randomUUID().slice(0, 10)}`,
        companyId,
        providerId: ev.providerId,
        providerName: prov?.name ?? ev.providerId,
        type: ev.type,
        pageType: ev.pageType,
        fromSnapshotId: ev.fromSnapshotId,
        toSnapshotId: ev.toSnapshotId,
        hypothesis: ev.hypothesis ?? null,
        confidence: ev.confidence ?? null,
        detectedAt: ev.detectedAt.toISOString(),
      });
    }
    this.changeEvents.set(companyId, existing);
  }

  async listCompanies() {
    return [...this.companies.values()].map((c) => {
      const relCount = [...this.relationships.values()].filter(
        (r) => r.companyId === c.id,
      ).length;
      let snapCount = 0;
      for (const list of this.snapshots.values()) {
        snapCount += list.filter((s) => s.companyId === c.id).length;
      }
      return { ...c, relationshipCount: relCount, snapshotCount: snapCount };
    });
  }

  async getCompanyDependencyDna(companyId: string) {
    const company = this.companies.get(companyId);
    if (!company) return null;
    const relationships = [...this.relationships.values()].filter(
      (r) => r.companyId === companyId,
    );
    return { company, relationships };
  }

  async listProviders() {
    return [...this.providers.values()].map((p) => ({
      ...p,
      website: null,
    }));
  }

  async getProviderBlastRadius(
    providerId: string,
    window?: { from?: Date; to?: Date },
  ) {
    const exists = [...this.providers.values()].some((p) => p.id === providerId);
    if (!exists) return null;
    const inputs = [...this.relationships.values()]
      .filter((r) => r.providerId === providerId)
      .map((r) => {
        const comp = this.companies.get(r.companyId);
        const evs = this.relationshipEvidences.get(r.id) ?? [];
        return {
          companyId: r.companyId,
          companyName: comp?.name ?? r.companyId,
          companyDomain: comp?.domain ?? r.companyId,
          providerId: r.providerId,
          class: r.class,
          confidence: r.confidence,
          evidences: evs.map((e) => ({ observedAt: new Date(e.capturedAt) })),
        };
      });
    return computeBlastRadius(providerId, inputs, window);
  }

  async getGraphData(filters: {
    minClass?: string;
    category?: string;
    company?: string;
  }) {
    const nodesMap = new Map<
      string,
      { id: string; type: "company" | "provider"; label: string; category?: string }
    >();
    const edges: Array<{
      id: string;
      source: string;
      target: string;
      class: string;
      confidence: number;
    }> = [];

    for (const rel of this.relationships.values()) {
      if (filters.category && rel.category !== filters.category) continue;
      if (filters.company && rel.companyId !== filters.company) continue;
      if (filters.minClass === "OBSERVED" && !rel.class.startsWith("OBSERVED_")) {
        continue;
      }
      const comp = this.companies.get(rel.companyId);
      nodesMap.set(rel.companyId, {
        id: rel.companyId,
        type: "company",
        label: comp?.domain ?? rel.companyId,
      });
      nodesMap.set(rel.providerId, {
        id: rel.providerId,
        type: "provider",
        label: rel.providerName,
        category: rel.category,
      });
      edges.push({
        id: rel.id,
        source: rel.companyId,
        target: rel.providerId,
        class: rel.class,
        confidence: rel.confidence,
      });
    }
    return { nodes: [...nodesMap.values()], edges };
  }

  async searchEvidence(filters: {
    q?: string;
    class?: string;
    company?: string;
    provider?: string;
    from?: Date;
    to?: Date;
  }) {
    const out: Array<{
      id: string;
      companyDomain: string;
      providerName: string;
      class: string;
      sourceUrl: string;
      excerpt: string;
      method: string;
      observedAt: string;
    }> = [];
    for (const rel of this.relationships.values()) {
      if (filters.class && rel.class !== filters.class) continue;
      if (filters.company && rel.companyId !== filters.company) continue;
      if (filters.provider && rel.providerId !== filters.provider) continue;
      const comp = this.companies.get(rel.companyId);
      const evs = this.relationshipEvidences.get(rel.id) ?? [];
      for (const ev of evs) {
        const obsMs = new Date(ev.capturedAt).getTime();
        if (filters.from && obsMs < filters.from.getTime()) continue;
        if (filters.to && obsMs > filters.to.getTime()) continue;
        if (
          filters.q &&
          !ev.excerpt.toLowerCase().includes(filters.q.toLowerCase()) &&
          !ev.sourceUrl.toLowerCase().includes(filters.q.toLowerCase()) &&
          !rel.providerName.toLowerCase().includes(filters.q.toLowerCase())
        ) {
          continue;
        }
        out.push({
          id: ev.id,
          companyDomain: comp?.domain ?? rel.companyId,
          providerName: rel.providerName,
          class: rel.class,
          sourceUrl: ev.sourceUrl,
          excerpt: ev.excerpt,
          method: ev.method,
          observedAt: ev.capturedAt,
        });
      }
    }
    return out;
  }

  async getStats() {
    const rels = [...this.relationships.values()].map((r) => {
      const c = this.companies.get(r.companyId);
      return {
        companyId: r.companyId,
        companyName: c?.name ?? r.companyId,
        companyDomain: c?.domain ?? r.companyId,
        providerId: r.providerId,
        providerName: r.providerName,
        category: r.category,
        class: r.class,
        confidence: r.confidence,
        firstSeenAt: new Date(r.firstSeenAt),
        lastSeenAt: new Date(r.lastSeenAt),
      };
    });
    const allChanges = [...this.changeEvents.values()].flat();
    return {
      companiesCount: this.companies.size,
      providersCount: this.providers.size,
      relationshipsCount: rels.length,
      verifiedCount: rels.filter((r) => r.class.startsWith("OBSERVED_")).length,
      recentChangesCount: allChanges.length,
      sharedProviders: computeSharedProviders(rels),
      concentration: computeCategoryConcentration(rels, this.companies.size),
      recentChanges: allChanges.slice(0, 20),
    };
  }
}

export class PrismaVendorGraphStore implements VendorGraphStore {
  async upsertCompany(domain: string, name?: string): Promise<CompanyRecord> {
    const prisma = getPrisma();
    const norm = domain.toLowerCase();
    const row = await prisma.company.upsert({
      where: { domain: norm },
      create: { domain: norm, name: name ?? norm },
      update: {},
    });
    return { ...row, createdAt: row.createdAt.toISOString() };
  }

  async createInvestigation(input: {
    companyId: string;
    budgetCredits: number;
    includeHistory: boolean;
  }): Promise<InvestigationRecord> {
    const prisma = getPrisma();
    const row = await prisma.investigation.create({
      data: {
        companyId: input.companyId,
        budgetCredits: input.budgetCredits,
        includeHistory: input.includeHistory,
      },
    });
    return {
      ...row,
      startedAt: row.startedAt?.toISOString() ?? null,
      finishedAt: row.finishedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listInvestigations(): Promise<InvestigationRecord[]> {
    const prisma = getPrisma();
    const rows = await prisma.investigation.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.map((row) => ({
      ...row,
      startedAt: row.startedAt?.toISOString() ?? null,
      finishedAt: row.finishedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async getInvestigation(id: string) {
    const prisma = getPrisma();
    const row = await prisma.investigation.findUnique({
      where: { id },
      include: {
        company: {
          include: {
            relationships: {
              include: {
                provider: true,
                evidences: { take: 1 },
              },
            },
          },
        },
        logs: { orderBy: { createdAt: "asc" } },
        snapshots: { include: { _count: { select: { observations: true } } } },
      },
    });
    if (!row) return null;
    const observationsCount = row.snapshots.reduce(
      (sum, s) => sum + s._count.observations,
      0,
    );
    return {
      investigation: {
        id: row.id,
        companyId: row.companyId,
        status: row.status,
        stage: row.stage,
        budgetCredits: row.budgetCredits,
        creditsUsed: row.creditsUsed,
        includeHistory: row.includeHistory,
        error: row.error,
        startedAt: row.startedAt?.toISOString() ?? null,
        finishedAt: row.finishedAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      },
      company: {
        ...row.company,
        createdAt: row.company.createdAt.toISOString(),
      },
      logs: row.logs.map((l) => ({
        ...l,
        createdAt: l.createdAt.toISOString(),
      })),
      snapshots: row.snapshots.map((s) => ({
        id: s.id,
        companyId: s.companyId,
        investigationId: s.investigationId,
        pageType: s.pageType,
        url: s.url,
        capturedAt: s.capturedAt.toISOString(),
        isArchived: s.isArchived,
        fetchOk: s.fetchOk,
        failureReason: s.failureReason,
        htmlArtifactId: s.htmlArtifactId,
        screenshotArtifactId: s.screenshotArtifactId,
      })),
      observationsCount,
      relationships: row.company.relationships.map((r) => ({
        id: r.id,
        companyId: r.companyId,
        providerId: r.providerId,
        providerName: r.provider.name,
        category: r.provider.category,
        class: r.class,
        confidence: r.confidence,
        explanation: r.explanation,
        firstSeenAt: r.firstSeenAt.toISOString(),
        lastSeenAt: r.lastSeenAt.toISOString(),
        sampleEvidenceUrl: r.evidences[0]?.sourceUrl,
      })),
    };
  }

  async updateInvestigation(
    id: string,
    patch: Partial<
      Pick<
        InvestigationRecord,
        "status" | "stage" | "creditsUsed" | "error" | "startedAt" | "finishedAt"
      >
    >,
  ): Promise<void> {
    const prisma = getPrisma();
    await prisma.investigation.update({
      where: { id },
      data: {
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.stage !== undefined ? { stage: patch.stage } : {}),
        ...(patch.creditsUsed !== undefined
          ? { creditsUsed: patch.creditsUsed }
          : {}),
        ...(patch.error !== undefined ? { error: patch.error } : {}),
        ...(patch.startedAt !== undefined
          ? { startedAt: patch.startedAt ? new Date(patch.startedAt) : null }
          : {}),
        ...(patch.finishedAt !== undefined
          ? { finishedAt: patch.finishedAt ? new Date(patch.finishedAt) : null }
          : {}),
      },
    });
  }

  async addLog(input: {
    investigationId: string;
    stage: string;
    level: string;
    message: string;
    data?: unknown;
  }): Promise<InvestigationLogRecord> {
    const prisma = getPrisma();
    const row = await prisma.investigationLog.create({
      data: {
        investigationId: input.investigationId,
        stage: input.stage,
        level: input.level,
        message: input.message,
        data: (input.data as object | undefined) ?? undefined,
      },
    });
    return { ...row, createdAt: row.createdAt.toISOString() };
  }

  async createArtifact(input: {
    apiRequestId?: string;
    sourceType: "SCRAPE_LIVE" | "SCRAPE_ARCHIVED" | "SCREENSHOT";
    sourceUrl: string;
    capturedAt: Date;
    sha256: string;
    contentType: string;
    bytes: number;
    storagePath: string;
  }): Promise<{ id: string }> {
    const prisma = getPrisma();
    return prisma.artifact.create({
      data: {
        apiRequestId: input.apiRequestId ?? null,
        sourceType: input.sourceType,
        sourceUrl: input.sourceUrl,
        capturedAt: input.capturedAt,
        sha256: input.sha256,
        contentType: input.contentType,
        bytes: input.bytes,
        storagePath: input.storagePath,
      },
      select: { id: true },
    });
  }

  async createSnapshot(input: {
    companyId: string;
    investigationId: string;
    pageType: VendorGraphPageType;
    url: string;
    capturedAt: Date;
    isArchived: boolean;
    fetchOk: boolean;
    failureReason?: string;
    htmlArtifactId?: string;
    screenshotArtifactId?: string;
  }): Promise<SnapshotRecord> {
    const prisma = getPrisma();
    const row = await prisma.snapshot.create({
      data: {
        companyId: input.companyId,
        investigationId: input.investigationId,
        pageType: input.pageType,
        url: input.url,
        capturedAt: input.capturedAt,
        isArchived: input.isArchived,
        fetchOk: input.fetchOk,
        failureReason: input.failureReason ?? null,
        htmlArtifactId: input.htmlArtifactId ?? null,
        screenshotArtifactId: input.screenshotArtifactId ?? null,
      },
    });
    return {
      ...row,
      capturedAt: row.capturedAt.toISOString(),
    };
  }

  async updateSnapshotScreenshot(
    snapshotId: string,
    screenshotArtifactId: string,
  ): Promise<void> {
    const prisma = getPrisma();
    await prisma.snapshot.update({
      where: { id: snapshotId },
      data: { screenshotArtifactId },
    });
  }

  async createObservations(
    snapshotId: string,
    items: Array<{
      registrableDomain: string;
      rawUrl: string;
      tag: string;
      attribute: string;
      context: string;
      isFirstParty: boolean;
    }>,
  ): Promise<ObservationRecord[]> {
    const prisma = getPrisma();
    const created: ObservationRecord[] = [];
    for (const item of items) {
      const row = await prisma.observation.create({
        data: {
          snapshotId,
          registrableDomain: item.registrableDomain,
          rawUrl: item.rawUrl,
          tag: item.tag,
          attribute: item.attribute,
          context: item.context.slice(0, 400),
          isFirstParty: item.isFirstParty,
        },
      });
      created.push({
        id: row.id,
        snapshotId: row.snapshotId,
        registrableDomain: row.registrableDomain,
        rawUrl: row.rawUrl,
        tag: row.tag,
        attribute: row.attribute,
        context: row.context,
        isFirstParty: row.isFirstParty,
      });
    }
    return created;
  }

  async upsertProvider(input: {
    name: string;
    category: CatalogProviderCategory;
    website?: string;
    identifiedBy: "CATALOG" | "LLM" | "MANUAL";
    registrableDomain: string;
  }) {
    const prisma = getPrisma();
    const provider = await prisma.provider.upsert({
      where: { name: input.name },
      create: {
        name: input.name,
        category: input.category,
        website: input.website ?? null,
        identifiedBy: input.identifiedBy,
      },
      update: {},
    });
    await prisma.providerDomain.upsert({
      where: { registrableDomain: input.registrableDomain.toLowerCase() },
      create: {
        registrableDomain: input.registrableDomain.toLowerCase(),
        providerId: provider.id,
      },
      update: {},
    });
    return { id: provider.id, name: provider.name, category: provider.category };
  }

  async upsertRelationshipWithEvidence(input: {
    companyId: string;
    providerId: string;
    class: VgRelationshipClass;
    confidence: number;
    explanation: string;
    firstSeenAt: Date;
    lastSeenAt: Date;
    evidences: Array<{
      observationId?: string;
      artifactId?: string;
      apiRequestId?: string;
      sourceType:
        | "SCRAPE_LIVE"
        | "SCRAPE_ARCHIVED"
        | "SCREENSHOT"
        | "DNS"
        | "GOOGLE_NEWS";
      sourceUrl: string;
      excerpt: string;
      observedAt: Date;
      method: string;
    }>;
  }): Promise<RelationshipSummary> {
    const prisma = getPrisma();
    const rel = await prisma.relationship.upsert({
      where: {
        companyId_providerId_class: {
          companyId: input.companyId,
          providerId: input.providerId,
          class: input.class,
        },
      },
      create: {
        companyId: input.companyId,
        providerId: input.providerId,
        class: input.class,
        confidence: input.confidence,
        explanation: input.explanation,
        firstSeenAt: input.firstSeenAt,
        lastSeenAt: input.lastSeenAt,
      },
      update: {
        confidence: input.confidence,
        explanation: input.explanation,
        lastSeenAt: input.lastSeenAt,
      },
      include: { provider: true },
    });

    for (const ev of input.evidences.slice(0, 5)) {
      await prisma.evidence.create({
        data: {
          relationshipId: rel.id,
          observationId: ev.observationId ?? null,
          artifactId: ev.artifactId ?? null,
          apiRequestId: ev.apiRequestId ?? null,
          sourceType: ev.sourceType,
          sourceUrl: ev.sourceUrl,
          excerpt: ev.excerpt.slice(0, 600),
          observedAt: ev.observedAt,
          method: ev.method,
        },
      });
    }

    return {
      id: rel.id,
      companyId: rel.companyId,
      providerId: rel.providerId,
      providerName: rel.provider.name,
      category: rel.provider.category,
      class: rel.class,
      confidence: rel.confidence,
      explanation: rel.explanation,
      firstSeenAt: rel.firstSeenAt.toISOString(),
      lastSeenAt: rel.lastSeenAt.toISOString(),
      sampleEvidenceUrl: input.evidences[0]?.sourceUrl,
    };
  }

  async getRelationshipEvidence(
    relationshipId: string,
  ): Promise<RelationshipEvidenceReplay | null> {
    const prisma = getPrisma();
    const rel = await prisma.relationship.findUnique({
      where: { id: relationshipId },
      include: {
        company: true,
        provider: true,
        evidences: {
          include: {
            artifact: true,
            apiRequest: true,
            observation: { include: { snapshot: true } },
          },
          orderBy: { observedAt: "desc" },
        },
      },
    });
    if (!rel) return null;

    return {
      relationship: {
        id: rel.id,
        class: rel.class,
        confidence: rel.confidence,
        ruleUsed: `${rel.class} deterministic rule (identity: ${rel.provider.identifiedBy})`,
        explanation: rel.explanation,
        providerName: rel.provider.name,
        category: rel.provider.category,
        companyDomain: rel.company.domain,
      },
      evidences: rel.evidences.map((ev) => ({
        id: ev.id,
        sourceUrl: ev.sourceUrl,
        capturedAt: ev.observedAt.toISOString(),
        isArchived: ev.sourceType === "SCRAPE_ARCHIVED",
        method: ev.method,
        excerpt: ev.excerpt,
        screenshotArtifactId:
          ev.observation?.snapshot.screenshotArtifactId ?? null,
        artifactSha256: ev.artifact?.sha256 ?? null,
        apiCall: ev.apiRequest
          ? {
              api: ev.apiRequest.api,
              credits: ev.apiRequest.credits,
              durationMs: ev.apiRequest.durationMs,
            }
          : null,
      })),
    };
  }

  async getArtifact(artifactId: string): Promise<ArtifactFileRecord | null> {
    const prisma = getPrisma();
    const art = await prisma.artifact.findUnique({
      where: { id: artifactId },
      select: {
        id: true,
        contentType: true,
        bytes: true,
        sha256: true,
        storagePath: true,
      },
    });
    return art ?? null;
  }

  async listCompanySnapshots(
    companyId: string,
  ): Promise<SnapshotRecord[] | null> {
    const prisma = getPrisma();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true },
    });
    if (!company) return null;
    const rows = await prisma.snapshot.findMany({
      where: { companyId },
      orderBy: { capturedAt: "asc" },
    });
    return rows.map((s) => ({
      ...s,
      capturedAt: s.capturedAt.toISOString(),
    }));
  }

  async listCompanyChanges(
    companyId: string,
  ): Promise<ChangeEventRecord[] | null> {
    const prisma = getPrisma();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true },
    });
    if (!company) return null;
    const rows = await prisma.changeEvent.findMany({
      where: { companyId },
      include: { provider: { select: { name: true } } },
      orderBy: { detectedAt: "desc" },
    });
    return rows.map((r) => ({
      id: r.id,
      companyId: r.companyId,
      providerId: r.providerId,
      providerName: r.provider.name,
      type: r.type,
      pageType: r.pageType,
      fromSnapshotId: r.fromSnapshotId,
      toSnapshotId: r.toSnapshotId,
      hypothesis: r.hypothesis,
      confidence: r.confidence,
      detectedAt: r.detectedAt.toISOString(),
    }));
  }

  async createChangeEvents(
    companyId: string,
    events: Array<{
      providerId: string;
      type: "ADDED" | "REMOVED" | "CHANGED" | "POSSIBLE_MIGRATION";
      pageType: VendorGraphPageType;
      fromSnapshotId: string;
      toSnapshotId: string;
      hypothesis?: string;
      confidence?: number;
      detectedAt: Date;
    }>,
  ): Promise<void> {
    const prisma = getPrisma();
    for (const ev of events) {
      await prisma.changeEvent.create({
        data: {
          companyId,
          providerId: ev.providerId,
          type: ev.type,
          pageType: ev.pageType,
          fromSnapshotId: ev.fromSnapshotId,
          toSnapshotId: ev.toSnapshotId,
          hypothesis: ev.hypothesis ?? null,
          confidence: ev.confidence ?? null,
          detectedAt: ev.detectedAt,
        },
      });
    }
  }

  async listCompanies() {
    const prisma = getPrisma();
    const rows = await prisma.company.findMany({
      include: {
        _count: { select: { relationships: true, snapshots: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      domain: c.domain,
      createdAt: c.createdAt.toISOString(),
      relationshipCount: c._count.relationships,
      snapshotCount: c._count.snapshots,
    }));
  }

  async getCompanyDependencyDna(companyId: string) {
    const prisma = getPrisma();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      include: {
        relationships: {
          include: { provider: true, evidences: { take: 1 } },
          orderBy: { confidence: "desc" },
        },
      },
    });
    if (!company) return null;
    return {
      company: {
        id: company.id,
        name: company.name,
        domain: company.domain,
        createdAt: company.createdAt.toISOString(),
      },
      relationships: company.relationships.map((r) => ({
        id: r.id,
        companyId: r.companyId,
        providerId: r.providerId,
        providerName: r.provider.name,
        category: r.provider.category,
        class: r.class,
        confidence: r.confidence,
        explanation: r.explanation,
        firstSeenAt: r.firstSeenAt.toISOString(),
        lastSeenAt: r.lastSeenAt.toISOString(),
        sampleEvidenceUrl: r.evidences[0]?.sourceUrl,
      })),
    };
  }

  async listProviders() {
    const prisma = getPrisma();
    return prisma.provider.findMany({
      select: { id: true, name: true, category: true, website: true },
      orderBy: { name: "asc" },
    });
  }

  async getProviderBlastRadius(
    providerId: string,
    window?: { from?: Date; to?: Date },
  ) {
    const prisma = getPrisma();
    const prov = await prisma.provider.findUnique({
      where: { id: providerId },
      select: { id: true },
    });
    if (!prov) return null;
    const rels = await prisma.relationship.findMany({
      where: { providerId },
      include: {
        company: true,
        evidences: { select: { observedAt: true } },
      },
    });
    return computeBlastRadius(
      providerId,
      rels.map((r) => ({
        companyId: r.companyId,
        companyName: r.company.name,
        companyDomain: r.company.domain,
        providerId: r.providerId,
        class: r.class,
        confidence: r.confidence,
        evidences: r.evidences,
      })),
      window,
    );
  }

  async getGraphData(filters: {
    minClass?: string;
    category?: string;
    company?: string;
  }) {
    const prisma = getPrisma();
    const rels = await prisma.relationship.findMany({
      where: {
        ...(filters.company ? { companyId: filters.company } : {}),
        ...(filters.category
          ? {
              provider: {
                category: filters.category as CatalogProviderCategory,
              },
            }
          : {}),
        ...(filters.minClass === "OBSERVED"
          ? { class: { in: ["OBSERVED_TECHNICAL", "OBSERVED_DNS"] } }
          : {}),
      },
      include: { company: true, provider: true },
    });

    const nodesMap = new Map<
      string,
      { id: string; type: "company" | "provider"; label: string; category?: string }
    >();
    const edges = rels.map((r) => {
      nodesMap.set(r.companyId, {
        id: r.companyId,
        type: "company",
        label: r.company.domain,
      });
      nodesMap.set(r.providerId, {
        id: r.providerId,
        type: "provider",
        label: r.provider.name,
        category: r.provider.category,
      });
      return {
        id: r.id,
        source: r.companyId,
        target: r.providerId,
        class: r.class,
        confidence: r.confidence,
      };
    });

    return { nodes: [...nodesMap.values()], edges };
  }

  async searchEvidence(filters: {
    q?: string;
    class?: string;
    company?: string;
    provider?: string;
    from?: Date;
    to?: Date;
  }) {
    const prisma = getPrisma();
    const rows = await prisma.evidence.findMany({
      where: {
        ...(filters.from || filters.to
          ? {
              observedAt: {
                ...(filters.from ? { gte: filters.from } : {}),
                ...(filters.to ? { lte: filters.to } : {}),
              },
            }
          : {}),
        ...(filters.q
          ? {
              OR: [
                { excerpt: { contains: filters.q, mode: "insensitive" } },
                { sourceUrl: { contains: filters.q, mode: "insensitive" } },
              ],
            }
          : {}),
        relationship: {
          ...(filters.class ? { class: filters.class as VgRelationshipClass } : {}),
          ...(filters.company ? { companyId: filters.company } : {}),
          ...(filters.provider ? { providerId: filters.provider } : {}),
        },
      },
      include: {
        relationship: { include: { company: true, provider: true } },
      },
      orderBy: { observedAt: "desc" },
      take: 100,
    });

    return rows.map((ev) => ({
      id: ev.id,
      companyDomain: ev.relationship.company.domain,
      providerName: ev.relationship.provider.name,
      class: ev.relationship.class,
      sourceUrl: ev.sourceUrl,
      excerpt: ev.excerpt,
      method: ev.method,
      observedAt: ev.observedAt.toISOString(),
    }));
  }

  async getStats() {
    const prisma = getPrisma();
    const [companiesCount, providersCount, rels, recentChanges] =
      await Promise.all([
        prisma.company.count(),
        prisma.provider.count(),
        prisma.relationship.findMany({
          include: { company: true, provider: true },
        }),
        prisma.changeEvent.findMany({
          include: { provider: { select: { name: true } } },
          orderBy: { detectedAt: "desc" },
          take: 20,
        }),
      ]);

    const mappedRels = rels.map((r) => ({
      companyId: r.companyId,
      companyName: r.company.name,
      companyDomain: r.company.domain,
      providerId: r.providerId,
      providerName: r.provider.name,
      category: r.provider.category,
      class: r.class,
      confidence: r.confidence,
      firstSeenAt: r.firstSeenAt,
      lastSeenAt: r.lastSeenAt,
    }));

    return {
      companiesCount,
      providersCount,
      relationshipsCount: rels.length,
      verifiedCount: rels.filter((r) => r.class.startsWith("OBSERVED_")).length,
      recentChangesCount: recentChanges.length,
      sharedProviders: computeSharedProviders(mappedRels),
      concentration: computeCategoryConcentration(mappedRels, companiesCount),
      recentChanges: recentChanges.map((r) => ({
        id: r.id,
        companyId: r.companyId,
        providerId: r.providerId,
        providerName: r.provider.name,
        type: r.type,
        pageType: r.pageType,
        fromSnapshotId: r.fromSnapshotId,
        toSnapshotId: r.toSnapshotId,
        hypothesis: r.hypothesis,
        confidence: r.confidence,
        detectedAt: r.detectedAt.toISOString(),
      })),
    };
  }
}
