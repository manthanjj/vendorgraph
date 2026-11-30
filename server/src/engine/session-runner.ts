import { EventEmitter } from "node:events";
import type { ResearchEventType, ResearchMode } from "@vendorgraph/shared";
import { SessionBudget } from "../executor/budget.js";
import { type Executor, getExecutor } from "../executor/executor.js";
import { getLlmProvider } from "../providers/llm/factory.js";
import type { LlmProvider } from "../providers/llm/types.js";
import type { ExecResult } from "../registry/types.js";
import {
  type ApiCallSummary,
  type CollectGap,
  collectTasks,
} from "./collect.js";
import { assessGaps } from "./gaps.js";
import { isOutOfPlaceRecord } from "./localize.js";
import { MODE_LIMITS } from "./modes.js";
import {
  type NormalizedCollectedRecord,
  normalizeCollectedOutputs,
} from "./normalize.js";
import { planResearch } from "./plan.js";
import { reasonFromRecords } from "./reason.js";
import { resolveEntities } from "./resolve.js";
import {
  PrismaResearchStore,
  type ResearchStore,
  type SessionRecord,
} from "./session-store.js";
import { synthesizeReport } from "./synthesize.js";
import { understandQuestion } from "./understand.js";
import { type DroppedClaim, validateClaims } from "./validate-claims.js";

export interface ResearchSseEvent {
  type: ResearchEventType;
  sessionId: string;
  timestamp: string;
  data: Record<string, unknown>;
}

export class SessionRunner {
  private readonly bus = new EventEmitter();
  private readonly freshSessions = new Map<string, boolean>();

  constructor(
    public readonly store: ResearchStore = new PrismaResearchStore(),
    private readonly llm: LlmProvider = getLlmProvider(),
    private readonly executor: Executor = getExecutor(),
    private readonly now: () => number = Date.now,
  ) {}

  emit(
    sessionId: string,
    type: ResearchEventType,
    data: Record<string, unknown>,
  ): void {
    const event: ResearchSseEvent = {
      type,
      sessionId,
      timestamp: new Date(this.now()).toISOString(),
      data,
    };
    this.bus.emit(sessionId, event);
  }

  subscribe(
    sessionId: string,
    listener: (ev: ResearchSseEvent) => void,
  ): () => void {
    this.bus.on(sessionId, listener);
    return () => {
      this.bus.off(sessionId, listener);
    };
  }

  async startSession(input: {
    question: string;
    mode?: ResearchMode;
    location?: string;
    playbookHint?: string;
    parentSessionId?: string;
    freshData?: boolean;
  }): Promise<SessionRecord> {
    const mode: ResearchMode = input.mode ?? "STANDARD";
    const limits = MODE_LIMITS[mode];
    const session = await this.store.createSession({
      question: input.question,
      mode,
      budgetCredits: limits.credits,
      location: input.location,
      playbookIds: input.playbookHint ? [input.playbookHint] : [],
      parentSessionId: input.parentSessionId,
    });
    if (input.freshData) {
      this.freshSessions.set(session.id, true);
    }

    queueMicrotask(() => {
      void this.executeSession(session.id);
    });

    return session;
  }

  async createFollowup(
    parentId: string,
    question: string,
  ): Promise<SessionRecord | null> {
    const parent = await this.store.getSession(parentId);
    if (!parent) return null;
    return this.startSession({
      question,
      mode: parent.session.mode,
      location: parent.session.location ?? undefined,
      playbookHint: parent.session.playbookIds[0],
      parentSessionId: parentId,
    });
  }

  async createDeeper(parentId: string): Promise<SessionRecord | null> {
    const parent = await this.store.getSession(parentId);
    if (!parent) return null;
    return this.startSession({
      question: parent.session.question,
      mode: "DEEP",
      location: parent.session.location ?? undefined,
      playbookHint: parent.session.playbookIds[0],
      parentSessionId: parentId,
    });
  }

  private async executeSession(sessionId: string): Promise<void> {
    const startedAtMs = this.now();
    try {
      const data = await this.store.getSession(sessionId);
      if (!data) return;
      const session = data.session;
      const limits = MODE_LIMITS[session.mode];
      let tokensUsed = 0;

      await this.store.updateSession(sessionId, { status: "RUNNING" });

      if (!this.llm.isConfigured()) {
        const stopReason = `LLM provider not configured: ${this.llm.name}`;
        await this.store.updateSession(sessionId, {
          status: "FAILED",
          stopReason,
        });
        this.emit(sessionId, "done", { status: "FAILED", stopReason });
        return;
      }

      // 1. Understand
      const understandStart = this.now();
      const uRes = await understandQuestion(session.question, this.llm);
      const understandMs = Math.max(0, this.now() - understandStart);
      if (!uRes.ok) {
        const stopReason = `${uRes.error.code}: ${uRes.error.message}`;
        await this.store.updateSession(sessionId, {
          status: "FAILED",
          stopReason,
        });
        this.emit(sessionId, "done", { status: "FAILED", stopReason });
        return;
      }
      tokensUsed += uRes.meta.tokensUsed ?? 0;

      this.emit(
        sessionId,
        "understand",
        uRes.data as unknown as Record<string, unknown>,
      );

      if (uRes.data.outcome !== "plan") {
        const stopReason =
          uRes.data.reason ??
          uRes.data.clarifyingQuestion ??
          `Outcome: ${uRes.data.outcome}`;
        await this.store.updateSession(sessionId, {
          status: "COMPLETED",
          playbookIds: uRes.data.recommendedPlaybooks,
          stopReason,
        });
        await this.store.saveReport(sessionId, {
          summary: stopReason,
          outcome: uRes.data.outcome,
        });
        this.emit(sessionId, "done", { status: "COMPLETED", stopReason });
        return;
      }

      if (tokensUsed >= limits.maxTokens) {
        await this.store.updateSession(sessionId, {
          status: "PARTIAL",
          stopReason: "TOKEN_LIMIT",
        });
        this.emit(sessionId, "done", {
          status: "PARTIAL",
          stopReason: "TOKEN_LIMIT",
        });
        return;
      }

      // 2. Plan & Estimate
      const freshData = this.freshSessions.get(sessionId) === true;
      this.freshSessions.delete(sessionId);

      const planStart = this.now();
      const pRes = await planResearch(
        session.question,
        uRes.data,
        limits.credits,
        this.llm,
        limits.maxCalls,
        session.mode,
      );
      let planMs = Math.max(0, this.now() - planStart);
      if (!pRes.ok) {
        const stopReason = `${pRes.error.code}: ${pRes.error.message}`;
        await this.store.updateSession(sessionId, {
          status: "FAILED",
          stopReason,
        });
        this.emit(sessionId, "done", { status: "FAILED", stopReason });
        return;
      }
      tokensUsed += pRes.meta.tokensUsed ?? 0;

      const plan = pRes.data;
      await this.store.updateSession(sessionId, {
        playbookIds: plan.playbooks,
      });
      this.emit(sessionId, "plan", {
        playbooks: plan.playbooks,
        taskCount: plan.tasks.length,
        trimmedCount: plan.trimmedTasks.length,
        trimmedTasks: plan.trimmedTasks.map((t) => ({
          taskId: t.taskId,
          capability: t.capability,
          registryId: t.registryId,
          estimatedCredits: t.estimatedCredits,
          skipReason: "BUDGET_TRIMMED",
        })),
        estimatedCredits: plan.totalEstimatedCredits,
        rawEstimatedCredits: plan.rawEstimatedCredits,
      });

      const budget = new SessionBudget(limits.credits);
      const sessionDedupe = new Map<string, ExecResult<unknown>>();

      let callsMade = 0;
      let roundsWithoutNewClaims = 0;
      let stopReason = "ROUND_LIMIT";

      const allRecords: NormalizedCollectedRecord[] = [];
      const allApisCalled: ApiCallSummary[] = [];
      const allGaps: CollectGap[] = [];
      let roundsCompleted = 0;
      const allAcceptedClaims: Array<{
        id: string;
        sectionKey: string;
        text: string;
        state: string;
        confidence: number;
      }> = [];
      const allDroppedClaims: DroppedClaim[] = [];
      let latestSummary = "No verified claims could be synthesized.";
      let latestOpportunities: string[] = [];
      let latestRisks: string[] = [];
      let latestUnknowns: string[] = [];

      let collectMs = 0;
      let reasonMs = 0;

      // Persist trimmed tasks in batch
      if (plan.trimmedTasks.length > 0) {
        await this.store.saveTasks(
          plan.trimmedTasks.map((trimmed) => ({
            sessionId,
            capability: trimmed.capability,
            registryId: trimmed.registryId,
            input: trimmed.input,
            dependsOn: trimmed.dependsOn,
            priority: trimmed.priority,
            status: "SKIPPED",
            round: 1,
            skipReason: "BUDGET_TRIMMED",
          })),
        );
      }

      let currentTasks = plan.tasks;
      const tasksPlanned = plan.tasks.map((t) => ({
        registryId: t.registryId,
        capability: t.capability,
        purpose: t.purpose,
        estimatedCredits: t.estimatedCredits,
      }));

      for (let round = 1; round <= limits.rounds; round++) {
        const remainingMs = limits.wallTimeMs - (this.now() - startedAtMs);
        if (remainingMs <= 0) {
          stopReason = "TIME_LIMIT";
          break;
        }
        if (round > 1) {
          const reserveMs = 10_000;
          if (remainingMs <= reserveMs) {
            stopReason = "TIME_LIMIT";
            break;
          }
          const avgCallMs =
            allApisCalled.length > 0
              ? Math.max(
                  500,
                  allApisCalled.reduce((acc, a) => acc + (a.durationMs ?? 0), 0) /
                    allApisCalled.length,
                )
              : 2_000;
          const estimatedRoundMs =
            Math.ceil(currentTasks.length / 8) * avgCallMs + reserveMs;
          if (remainingMs < estimatedRoundMs) {
            const affordableBatches = Math.floor(
              (remainingMs - reserveMs) / avgCallMs,
            );
            if (affordableBatches < 1) {
              stopReason = "TIME_LIMIT";
              break;
            }
            currentTasks = currentTasks.slice(0, affordableBatches * 8);
          }
        }
        if (tokensUsed >= limits.maxTokens) {
          stopReason = "TOKEN_LIMIT";
          break;
        }

        const savedRoundEntities = await this.store.saveTasks(
          currentTasks.map((t) => ({
            sessionId,
            capability: t.capability,
            registryId: t.registryId,
            input: t.input,
            dependsOn: t.dependsOn,
            priority: t.priority,
            status: "PENDING",
            round,
          })),
        );
        const savedRoundTasks = currentTasks.map((task, idx) => ({
          dbTaskId: savedRoundEntities[idx]!.id,
          task,
        }));

        // 3. Collect
        const collectStart = this.now();
        const collected = await collectTasks({
          sessionId,
          tasks: savedRoundTasks,
          maxCalls: limits.maxCalls,
          callsMadeAlready: callsMade,
          concurrency: 8,
          skipCache: freshData,
          budget,
          sessionDedupe,
          executor: this.executor,
          store: this.store,
          onTaskEvent: (ev) => this.emit(sessionId, "task", ev),
          onApiEvent: (ev) => this.emit(sessionId, "api", ev),
        });
        collectMs += Math.max(0, this.now() - collectStart);
        callsMade = collected.callsMade;
        allApisCalled.push(...collected.apisCalled);
        allGaps.push(...collected.gaps);
        roundsCompleted++;

        if (collected.gaps.length > 0) {
          this.emit(sessionId, "gap", {
            round,
            gaps: collected.gaps,
          });
        }

        // 4. Normalize (filter out-of-place geographic results)
        const roundRecords = (
          await normalizeCollectedOutputs(
            sessionId,
            collected.outputs,
            this.store,
          )
        ).filter(
          (r) => !isOutOfPlaceRecord(r, session.question, session.location),
        );
        allRecords.push(...roundRecords);

        // 5. Reason & Validate Claims (if token budget allows)
        let newAcceptedThisRound = 0;
        if (allRecords.length > 0 && tokensUsed < limits.maxTokens) {
          const reasonStart = this.now();
          const reasonRes = await reasonFromRecords({
            question: session.question,
            records: allRecords,
            llm: this.llm,
            maxRecords: limits.maxReasonRecords,
          });
          reasonMs += Math.max(0, this.now() - reasonStart);

          if (reasonRes.ok) {
            tokensUsed += reasonRes.meta.tokensUsed ?? 0;
            latestSummary = reasonRes.data.summary;
            latestOpportunities = reasonRes.data.opportunities;
            latestRisks = reasonRes.data.risks;
            latestUnknowns = reasonRes.data.unknowns;

            const validated = validateClaims(reasonRes.data.claims, allRecords);
            allDroppedClaims.push(...validated.dropped);

            if (validated.accepted.length > 0) {
              const savedClaims = await this.store.saveClaims(
                sessionId,
                validated.accepted,
              );
              newAcceptedThisRound = savedClaims.length;
              allAcceptedClaims.push(...savedClaims);
              for (const sc of savedClaims) {
                this.emit(sessionId, "claim", sc);
              }
            }
          }
        }

        roundsWithoutNewClaims =
          newAcceptedThisRound === 0 ? roundsWithoutNewClaims + 1 : 0;

        // 6. Gaps assessment
        const gapCheck = assessGaps({
          round,
          maxRounds: limits.rounds,
          callsMade,
          maxCalls: limits.maxCalls,
          budgetRemaining: budget.remaining(),
          elapsedMs: this.now() - startedAtMs,
          wallTimeMs: limits.wallTimeMs,
          tokensUsed,
          maxTokens: limits.maxTokens,
          collectGaps: collected.gaps,
          unknowns: latestUnknowns,
          roundsWithoutNewClaims,
        });
        stopReason = gapCheck.stopReason;

        if (!gapCheck.shouldContinue) {
          break;
        }

        const timeRemainingForFollowup =
          limits.wallTimeMs - (this.now() - startedAtMs);
        if (timeRemainingForFollowup < 25_000) {
          stopReason = "TIME_LIMIT";
          break;
        }
        if (budget.remaining() < 5) {
          stopReason = "BUDGET_EXHAUSTED";
          break;
        }
        if (callsMade >= limits.maxCalls) {
          stopReason = "CALL_LIMIT";
          break;
        }

        const followPlanStart = this.now();
        const followPlan = await planResearch(
          `${session.question} (Focus on gaps: ${gapCheck.openGaps.slice(0, 3).join("; ")})`,
          uRes.data,
          budget.remaining(),
          this.llm,
          limits.maxCalls - callsMade,
          session.mode,
          "extract",
        );
        planMs += Math.max(0, this.now() - followPlanStart);
        if (followPlan.ok) {
          tokensUsed += followPlan.meta.tokensUsed ?? 0;
        }
        if (!followPlan.ok || followPlan.data.tasks.length === 0) {
          stopReason = "NO_FOLLOWUP_TASKS";
          break;
        }
        currentTasks = followPlan.data.tasks;
      }

      // 7. Resolve entities & Synthesize final report
      const totalMs = Math.max(0, this.now() - startedAtMs);
      const timings = {
        understandMs,
        planMs,
        collectMs,
        reasonMs,
        totalMs,
      };
      const entities = resolveEntities(allRecords);
      const reportSections = synthesizeReport({
        summary: latestSummary,
        acceptedClaims: allAcceptedClaims,
        droppedClaims: allDroppedClaims,
        opportunities: latestOpportunities,
        risks: latestRisks,
        unknowns: latestUnknowns,
        entities,
        playbooks: plan.playbooks,
        tasksPlanned,
        apisCalled: allApisCalled,
        gaps: allGaps,
        creditsUsed: budget.used(),
        stopReason,
        timings,
        records: allRecords,
      });

      await this.store.saveReport(sessionId, reportSections, 1);
      this.emit(sessionId, "report", {
        sections: reportSections as unknown as Record<string, unknown>,
      });

      // COMPLETED when at least one full round ran, the report has verified
      // claims and most API calls succeeded. A few failed calls (gaps) or a
      // later round cut by the time limit no longer mark the whole run PARTIAL;
      // they are still listed in the report's methodology.
      const failedCalls = allApisCalled.filter((a) => !a.ok).length;
      const failureRatio =
        allApisCalled.length > 0 ? failedCalls / allApisCalled.length : 1;
      const finalStatus =
        roundsCompleted >= 1 &&
        allAcceptedClaims.length > 0 &&
        failureRatio <= 0.3
          ? "COMPLETED"
          : "PARTIAL";
      await this.store.updateSession(sessionId, {
        status: finalStatus,
        creditsUsed: budget.used(),
        stopReason,
      });
      this.emit(sessionId, "done", {
        status: finalStatus,
        creditsUsed: budget.used(),
        tokensUsed,
        stopReason,
        timings,
        cacheHits: allApisCalled.filter((a) => a.cacheHit).length,
      });
    } catch (err) {
      const stopReason = err instanceof Error ? err.message : String(err);
      await this.store.updateSession(sessionId, {
        status: "FAILED",
        stopReason,
      });
      this.emit(sessionId, "done", { status: "FAILED", stopReason });
    }
  }
}
