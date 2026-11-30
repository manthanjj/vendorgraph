import type { CollectedTaskOutput } from "./collect.js";
import type { ResearchStore } from "./session-store.js";

export interface NormalizedCollectedRecord {
  recordId: string;
  sourceId: string;
  url: string;
  title?: string;
  entityName?: string;
  kind: string;
  data: unknown;
}

export async function normalizeCollectedOutputs(
  sessionId: string,
  outputs: CollectedTaskOutput[],
  store: ResearchStore,
): Promise<NormalizedCollectedRecord[]> {
  const records: NormalizedCollectedRecord[] = [];

  for (const out of outputs) {
    if (!out.result.ok) continue;
    const normalized = out.spec.normalize(out.result.data, {
      registryId: out.spec.id,
      sessionId,
      taskId: out.dbTaskId,
      retrievedAt: new Date(),
    });

    for (const rec of normalized.slice(0, 10)) {
      const url =
        rec.url ??
        `${out.spec.baseUrl ?? "https://api.scrapingdog.com"}${out.spec.endpoint}`;
      const saved = await store.saveSourceAndRecords({
        url,
        title: rec.title,
        publisher: rec.publisher,
        apiRequestId: out.result.meta.apiRequestId,
        records: [{ kind: rec.kind, data: rec.data }],
      });
      for (const sr of saved) {
        records.push({
          recordId: sr.recordId,
          sourceId: sr.sourceId,
          url: sr.url,
          title: rec.title,
          entityName: rec.entityName,
          kind: rec.kind,
          data: sr.data,
        });
      }
    }
  }

  return records;
}
