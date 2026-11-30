import pino from "pino";
import { getPrisma } from "../db/prisma.js";
import type { ExecErrorType } from "../registry/types.js";

export interface ApiRequestLogInput {
  investigationId?: string;
  taskId?: string;
  registryId?: string;
  api: string;
  paramsHash: string;
  paramsRedacted: Record<string, unknown>;
  httpStatus?: number;
  ok: boolean;
  credits: number;
  durationMs: number;
  cacheHit: boolean;
  retryCount?: number;
  errorCode?: string;
  errorType?: ExecErrorType;
  providerMeta?: Record<string, unknown>;
}

export interface ApiRequestStore {
  record(entry: ApiRequestLogInput): Promise<string | undefined>;
}

export interface IntegrationStateUpdate {
  registryId: string;
  ok: boolean;
  at: Date;
  isSmoke?: boolean;
}

export interface IntegrationStateStore {
  recordOutcome(update: IntegrationStateUpdate): Promise<void>;
}

export class PrismaApiRequestStore implements ApiRequestStore {
  private readonly logger = pino({ name: "executor-api-store" });

  async record(entry: ApiRequestLogInput): Promise<string | undefined> {
    try {
      const prisma = getPrisma();
      const row = await prisma.apiRequest.create({
        data: {
          investigationId: entry.investigationId ?? null,
          taskId: entry.taskId ?? null,
          registryId: entry.registryId ?? null,
          api: entry.api,
          paramsHash: entry.paramsHash,
          paramsRedacted: entry.paramsRedacted as object,
          httpStatus: entry.httpStatus ?? null,
          ok: entry.ok,
          credits: entry.credits,
          durationMs: entry.durationMs,
          cacheHit: entry.cacheHit,
          retryCount: entry.retryCount ?? 0,
          errorCode: entry.errorCode ?? null,
          errorType: entry.errorType ?? null,
          providerMeta: (entry.providerMeta as object | undefined) ?? undefined,
        },
        select: { id: true },
      });
      return row.id;
    } catch (err) {
      this.logger.warn(
        {
          err: err instanceof Error ? err.message : String(err),
          api: entry.api,
          registryId: entry.registryId,
        },
        "Could not persist ApiRequest row to database",
      );
      return undefined;
    }
  }
}

export class PrismaIntegrationStateStore implements IntegrationStateStore {
  private readonly logger = pino({ name: "executor-state-store" });

  async recordOutcome(update: IntegrationStateUpdate): Promise<void> {
    try {
      const prisma = getPrisma();
      await prisma.integrationState.upsert({
        where: { registryId: update.registryId },
        create: {
          registryId: update.registryId,
          lastSuccessAt: update.ok ? update.at : null,
          lastFailureAt: update.ok ? null : update.at,
          lastSmokeAt: update.isSmoke ? update.at : null,
        },
        update: {
          ...(update.ok
            ? { lastSuccessAt: update.at }
            : { lastFailureAt: update.at }),
          ...(update.isSmoke ? { lastSmokeAt: update.at } : {}),
        },
      });
    } catch (err) {
      this.logger.warn(
        {
          err: err instanceof Error ? err.message : String(err),
          registryId: update.registryId,
        },
        "Could not update IntegrationState in database",
      );
    }
  }
}
