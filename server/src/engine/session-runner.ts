import { EventEmitter } from "node:events";
import type { ResearchEventType, ResearchMode } from "@vendorgraph/shared";
import { getLlmProvider } from "../providers/llm/openai.js";
import type { LlmProvider } from "../providers/llm/types.js";
import { PrismaResearchStore, type ResearchStore, type SessionRecord } from "./session-store.js";

export const MODE_BUDGETS: Record<ResearchMode, number> = {
  QUICK: 60,
  STANDARD: 200,
  DEEP: 500,
};

export interface ResearchSseEvent {
  type: ResearchEventType;
  sessionId: string;
  timestamp: string;
  data: Record<string, unknown>;
}

export class SessionRunner {
  private readonly bus = new EventEmitter();

  constructor(
    public readonly store: ResearchStore = new PrismaResearchStore(),
    private readonly llm: LlmProvider = getLlmProvider(),
  ) {}

  emit(
    sessionId: string,
    type: ResearchEventType,
    data: Record<string, unknown>,
  ): void {
    const event: ResearchSseEvent = {
      type,
      sessionId,
      timestamp: new Date().toISOString(),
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
  }): Promise<SessionRecord> {
    const mode: ResearchMode = input.mode ?? "STANDARD";
    const session = await this.store.createSession({
      question: input.question,
      mode,
      budgetCredits: MODE_BUDGETS[mode],
      location: input.location,
      playbookIds: input.playbookHint ? [input.playbookHint] : [],
      parentSessionId: input.parentSessionId,
    });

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
    try {
      await this.store.updateSession(sessionId, { status: "RUNNING" });

      if (!this.llm.isConfigured()) {
        const stopReason = "ADAPTER_DISABLED: OPENAI_API_KEY is not configured";
        await this.store.updateSession(sessionId, {
          status: "FAILED",
          stopReason,
        });
        this.emit(sessionId, "done", { status: "FAILED", stopReason });
        return;
      }

      // Session pipeline hook: emits structured lifecycle events when LLM is configured
      this.emit(sessionId, "understand", { status: "started" });
      await this.store.updateSession(sessionId, {
        status: "PARTIAL",
        stopReason: "ENGINE_PIPELINE_PENDING_E6",
      });
      this.emit(sessionId, "done", {
        status: "PARTIAL",
        stopReason: "ENGINE_PIPELINE_PENDING_E6",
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
