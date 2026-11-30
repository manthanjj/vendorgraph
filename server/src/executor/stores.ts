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

export interface PersistedCacheEntry {
  paramsHash: string;
  api: string;
  data: unknown;
  contentType?: string;
  httpStatus: number;
  storedAt: number;
}

export interface CacheStore {
  get(paramsHash: string, maxAgeMs: number, nowMs: number): Promise<PersistedCacheEntry | null>;
  set(entry: PersistedCacheEntry): Promise<void>;
}

export class MemoryCacheStore implements CacheStore {
  private readonly map = new Map<string, PersistedCacheEntry>();

  async get(
    paramsHash: string,
    maxAgeMs: number,
    nowMs: number,
  ): Promise<PersistedCacheEntry | null> {
    const entry = this.map.get(paramsHash);
    if (!entry) return null;
    if (nowMs - entry.storedAt >= maxAgeMs) return null;
    return entry;
  }

  async set(entry: PersistedCacheEntry): Promise<void> {
    this.map.set(entry.paramsHash, entry);
  }
}

export class PrismaCacheStore implements CacheStore {
  private readonly logger = pino({ name: "executor-cache-store" });

  async get(
    paramsHash: string,
    maxAgeMs: number,
    nowMs: number,
  ): Promise<PersistedCacheEntry | null> {
    try {
      const prisma = getPrisma();
      const row = await prisma.apiCache.findUnique({
        where: { paramsHash },
      });
      if (!row) return null;
      const storedAt = row.storedAt.getTime();
      if (nowMs - storedAt >= maxAgeMs) return null;
      const payload = row.textData !== null ? row.textData : row.data;
      return {
        paramsHash: row.paramsHash,
        api: row.api,
        data: payload,
        contentType: row.contentType ?? undefined,
        httpStatus: row.httpStatus,
        storedAt,
      };
    } catch (err) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err), paramsHash },
        "Could not read ApiCache from database",
      );
      return null;
    }
  }

  async set(entry: PersistedCacheEntry): Promise<void> {
    if (Buffer.isBuffer(entry.data) || entry.data instanceof ArrayBuffer) {
      return;
    }
    try {
      const prisma = getPrisma();
      const isText = typeof entry.data === "string";
      await prisma.apiCache.upsert({
        where: { paramsHash: entry.paramsHash },
        create: {
          paramsHash: entry.paramsHash,
          api: entry.api,
          data: isText ? undefined : (entry.data as object),
          textData: isText ? (entry.data as string) : null,
          contentType: entry.contentType ?? null,
          httpStatus: entry.httpStatus,
          storedAt: new Date(entry.storedAt),
        },
        update: {
          data: isText ? undefined : (entry.data as object),
          textData: isText ? (entry.data as string) : null,
          contentType: entry.contentType ?? null,
          httpStatus: entry.httpStatus,
          storedAt: new Date(entry.storedAt),
        },
      });
    } catch (err) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err), paramsHash: entry.paramsHash },
        "Could not persist ApiCache row to database",
      );
    }
  }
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
