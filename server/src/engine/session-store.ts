import crypto from "node:crypto";
import type { ResearchMode } from "@vendorgraph/shared";
import { getPrisma } from "../db/prisma.js";

export type SessionStatus =
  | "QUEUED"
  | "RUNNING"
  | "COMPLETED"
  | "PARTIAL"
  | "FAILED"
  | "CANCELLED";

export type TaskStatus =
  | "PENDING"
  | "RUNNING"
  | "COMPLETED"
  | "FAILED"
  | "SKIPPED";

export interface SessionRecord {
  id: string;
  question: string;
  mode: ResearchMode;
  budgetCredits: number;
  creditsUsed: number;
  status: SessionStatus;
  playbookIds: string[];
  location: string | null;
  timeContext: string | null;
  parentSessionId: string | null;
  stopReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskRecord {
  id: string;
  sessionId: string;
  capability: string;
  registryId: string;
  input: unknown;
  dependsOn: string[];
  priority: number;
  status: TaskStatus;
  round: number;
  skipReason: string | null;
  createdAt: string;
}

export interface ReportRecord {
  id: string;
  sessionId: string;
  version: number;
  sections: unknown;
  saved: boolean;
  createdAt: string;
}

export interface ClaimEvidenceDetail {
  claim: {
    id: string;
    sessionId: string;
    sectionKey: string;
    text: string;
    state: string;
    confidence: number;
    createdAt: string;
  };
  evidences: Array<{
    id: string;
    quote: string | null;
    record: {
      id: string;
      kind: string;
      data: unknown;
      source: {
        id: string;
        url: string;
        title: string | null;
        publisher: string | null;
        publishedAt: string | null;
        retrievedAt: string;
      };
    } | null;
    source: {
      id: string;
      url: string;
      title: string | null;
      publisher: string | null;
      publishedAt: string | null;
      retrievedAt: string;
    } | null;
  }>;
}

export interface CreateSessionInput {
  question: string;
  mode: ResearchMode;
  budgetCredits: number;
  location?: string;
  playbookIds?: string[];
  parentSessionId?: string;
}

export interface ResearchStore {
  createSession(input: CreateSessionInput): Promise<SessionRecord>;
  listSessions(): Promise<SessionRecord[]>;
  getSession(
    id: string,
  ): Promise<{ session: SessionRecord; tasks: TaskRecord[] } | null>;
  updateSession(
    id: string,
    patch: Partial<
      Pick<
        SessionRecord,
        "status" | "creditsUsed" | "playbookIds" | "stopReason"
      >
    >,
  ): Promise<void>;
  getLatestReport(sessionId: string): Promise<ReportRecord | null>;
  saveReport(
    sessionId: string,
    sections: unknown,
    version?: number,
  ): Promise<ReportRecord>;
  getClaimEvidence(claimId: string): Promise<ClaimEvidenceDetail | null>;
}

export class MemoryResearchStore implements ResearchStore {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly tasks = new Map<string, TaskRecord[]>();
  private readonly reports = new Map<string, ReportRecord[]>();
  private readonly claims = new Map<string, ClaimEvidenceDetail>();

  async createSession(input: CreateSessionInput): Promise<SessionRecord> {
    const now = new Date().toISOString();
    const rec: SessionRecord = {
      id: `rs_${crypto.randomUUID().slice(0, 12)}`,
      question: input.question,
      mode: input.mode,
      budgetCredits: input.budgetCredits,
      creditsUsed: 0,
      status: "QUEUED",
      playbookIds: input.playbookIds ?? [],
      location: input.location ?? null,
      timeContext: null,
      parentSessionId: input.parentSessionId ?? null,
      stopReason: null,
      createdAt: now,
      updatedAt: now,
    };
    this.sessions.set(rec.id, rec);
    this.tasks.set(rec.id, []);
    return rec;
  }

  async listSessions(): Promise<SessionRecord[]> {
    return [...this.sessions.values()].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }

  async getSession(
    id: string,
  ): Promise<{ session: SessionRecord; tasks: TaskRecord[] } | null> {
    const session = this.sessions.get(id);
    if (!session) return null;
    return { session, tasks: this.tasks.get(id) ?? [] };
  }

  async updateSession(
    id: string,
    patch: Partial<
      Pick<
        SessionRecord,
        "status" | "creditsUsed" | "playbookIds" | "stopReason"
      >
    >,
  ): Promise<void> {
    const existing = this.sessions.get(id);
    if (!existing) return;
    this.sessions.set(id, {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  }

  async getLatestReport(sessionId: string): Promise<ReportRecord | null> {
    const list = this.reports.get(sessionId) ?? [];
    if (list.length === 0) return null;
    return list[list.length - 1] ?? null;
  }

  async saveReport(
    sessionId: string,
    sections: unknown,
    version = 1,
  ): Promise<ReportRecord> {
    const rec: ReportRecord = {
      id: `rep_${crypto.randomUUID().slice(0, 12)}`,
      sessionId,
      version,
      sections,
      saved: true,
      createdAt: new Date().toISOString(),
    };
    const list = this.reports.get(sessionId) ?? [];
    list.push(rec);
    this.reports.set(sessionId, list);
    return rec;
  }

  seedClaimEvidence(detail: ClaimEvidenceDetail): void {
    this.claims.set(detail.claim.id, detail);
  }

  async getClaimEvidence(claimId: string): Promise<ClaimEvidenceDetail | null> {
    return this.claims.get(claimId) ?? null;
  }
}

export class PrismaResearchStore implements ResearchStore {
  async createSession(input: CreateSessionInput): Promise<SessionRecord> {
    const prisma = getPrisma();
    const row = await prisma.researchSession.create({
      data: {
        question: input.question,
        mode: input.mode,
        budgetCredits: input.budgetCredits,
        location: input.location ?? null,
        playbookIds: input.playbookIds ?? [],
        parentSessionId: input.parentSessionId ?? null,
      },
    });
    return {
      ...row,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listSessions(): Promise<SessionRecord[]> {
    const prisma = getPrisma();
    const rows = await prisma.researchSession.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async getSession(
    id: string,
  ): Promise<{ session: SessionRecord; tasks: TaskRecord[] } | null> {
    const prisma = getPrisma();
    const row = await prisma.researchSession.findUnique({
      where: { id },
      include: { tasks: { orderBy: [{ round: "asc" }, { priority: "desc" }] } },
    });
    if (!row) return null;
    return {
      session: {
        id: row.id,
        question: row.question,
        mode: row.mode,
        budgetCredits: row.budgetCredits,
        creditsUsed: row.creditsUsed,
        status: row.status,
        playbookIds: row.playbookIds,
        location: row.location,
        timeContext: row.timeContext,
        parentSessionId: row.parentSessionId,
        stopReason: row.stopReason,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      },
      tasks: row.tasks.map((t) => ({
        ...t,
        createdAt: t.createdAt.toISOString(),
      })),
    };
  }

  async updateSession(
    id: string,
    patch: Partial<
      Pick<
        SessionRecord,
        "status" | "creditsUsed" | "playbookIds" | "stopReason"
      >
    >,
  ): Promise<void> {
    const prisma = getPrisma();
    await prisma.researchSession.update({
      where: { id },
      data: patch,
    });
  }

  async getLatestReport(sessionId: string): Promise<ReportRecord | null> {
    const prisma = getPrisma();
    const row = await prisma.report.findFirst({
      where: { sessionId },
      orderBy: { version: "desc" },
    });
    if (!row) return null;
    return {
      ...row,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async saveReport(
    sessionId: string,
    sections: unknown,
    version = 1,
  ): Promise<ReportRecord> {
    const prisma = getPrisma();
    const row = await prisma.report.create({
      data: {
        sessionId,
        version,
        sections: sections as object,
        saved: true,
      },
    });
    return {
      ...row,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async getClaimEvidence(claimId: string): Promise<ClaimEvidenceDetail | null> {
    const prisma = getPrisma();
    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: {
        evidences: {
          include: {
            record: { include: { source: true } },
            source: true,
          },
        },
      },
    });
    if (!claim) return null;
    return {
      claim: {
        id: claim.id,
        sessionId: claim.sessionId,
        sectionKey: claim.sectionKey,
        text: claim.text,
        state: claim.state,
        confidence: claim.confidence,
        createdAt: claim.createdAt.toISOString(),
      },
      evidences: claim.evidences.map((ev) => ({
        id: ev.id,
        quote: ev.quote,
        record: ev.record
          ? {
              id: ev.record.id,
              kind: ev.record.kind,
              data: ev.record.data,
              source: {
                id: ev.record.source.id,
                url: ev.record.source.url,
                title: ev.record.source.title,
                publisher: ev.record.source.publisher,
                publishedAt: ev.record.source.publishedAt?.toISOString() ?? null,
                retrievedAt: ev.record.source.retrievedAt.toISOString(),
              },
            }
          : null,
        source: ev.source
          ? {
              id: ev.source.id,
              url: ev.source.url,
              title: ev.source.title,
              publisher: ev.source.publisher,
              publishedAt: ev.source.publishedAt?.toISOString() ?? null,
              retrievedAt: ev.source.retrievedAt.toISOString(),
            }
          : null,
      })),
    };
  }
}
