import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import type { Express } from "express";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { SessionRunner } from "../src/engine/session-runner.js";
import { MemoryResearchStore } from "../src/engine/session-store.js";
import { Executor } from "../src/executor/executor.js";
import { ScrapingdogClient } from "../src/integrations/scrapingdog/client.js";
import { OpenAILlmProvider } from "../src/providers/llm/openai.js";

interface InjectResult {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  json: <T>() => T;
  text: string;
}

async function inject(
  app: Express,
  opts: { method: string; url: string; body?: unknown },
): Promise<InjectResult> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    const req = new IncomingMessage(socket);
    req.method = opts.method;
    req.url = opts.url;

    const rawBody =
      opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
    req.headers = {
      host: "localhost",
      ...(rawBody
        ? {
            "content-type": "application/json",
            "content-length": String(Buffer.byteLength(rawBody)),
          }
        : {}),
    };

    const res = new ServerResponse(req);
    const chunks: Buffer[] = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = ((chunk: unknown, ...args: unknown[]) => {
      if (chunk) {
        chunks.push(
          Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)),
        );
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return origWrite(chunk as any, ...(args as any[]));
    }) as typeof res.write;

    res.end = ((chunk?: unknown, ...args: unknown[]) => {
      if (chunk && typeof chunk !== "function") {
        chunks.push(
          Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)),
        );
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const out = origEnd(chunk as any, ...(args as any[]));
      const text = Buffer.concat(chunks).toString("utf8");
      const headers: Record<string, string | string[] | undefined> = {};
      for (const [k, v] of Object.entries(res.getHeaders())) {
        headers[k.toLowerCase()] = v as string | string[] | undefined;
      }
      resolve({
        status: res.statusCode,
        headers,
        text,
        json: <T>() => JSON.parse(text) as T,
      });
      return out;
    }) as typeof res.end;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    app(req as any, res as any, (err?: unknown) => {
      if (err) reject(err);
    });

    queueMicrotask(() => {
      if (rawBody !== undefined) {
        req.push(Buffer.from(rawBody));
      }
      req.push(null);
    });
  });
}

function makeTestApp() {
  const store = new MemoryResearchStore();
  const llm = new OpenAILlmProvider({ apiKey: "" });
  const runner = new SessionRunner(store, llm);
  const executor = new Executor({ providerApiKeys: { scrapingdog: undefined } });
  const scrapingdogClient = new ScrapingdogClient({ apiKey: "" });
  const app = createApp({ runner, executor, scrapingdogClient });
  return { app, store };
}

describe("HTTP API routes (research & integrations)", () => {
  it("validates POST /api/research and returns 202 { id }", async () => {
    const { app } = makeTestApp();

    const badRes = await inject(app, {
      method: "POST",
      url: "/api/research",
      body: { question: "hi" },
    });
    expect(badRes.status).toBe(400);
    expect(badRes.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );

    const okRes = await inject(app, {
      method: "POST",
      url: "/api/research",
      body: {
        question: "Bisleri distribution in Jaipur",
        mode: "STANDARD",
        location: "Jaipur",
      },
    });
    expect(okRes.status).toBe(202);
    const created = okRes.json<{ id: string }>();
    expect(created.id).toMatch(/^rs_/);

    await new Promise((r) => setTimeout(r, 20));

    const detailRes = await inject(app, {
      method: "GET",
      url: `/api/research/${created.id}`,
    });
    expect(detailRes.status).toBe(200);
    const detail = detailRes.json<{
      session: { id: string; budgetCredits: number };
      tasks: unknown[];
    }>();
    expect(detail.session.id).toBe(created.id);
    expect(detail.session.budgetCredits).toBe(200);

    const historyRes = await inject(app, {
      method: "GET",
      url: "/api/research",
    });
    expect(historyRes.status).toBe(200);
    const history = historyRes.json<{ sessions: Array<{ id: string }> }>();
    expect(history.sessions.some((s) => s.id === created.id)).toBe(true);
  });

  it("supports followup, deeper, report, and claim evidence routes", async () => {
    const { app, store } = makeTestApp();

    const parentRes = await inject(app, {
      method: "POST",
      url: "/api/research",
      body: { question: "Tata Salt prices", mode: "QUICK" },
    });
    const parent = parentRes.json<{ id: string }>();

    await store.saveReport(parent.id, { summary: "Test report" }, 1);
    store.seedClaimEvidence({
      claim: {
        id: "clm_1",
        sessionId: parent.id,
        sectionKey: "summary",
        text: "Tata Salt 1 kg is listed at Rs 28.",
        state: "OBSERVED",
        confidence: 0.9,
        createdAt: new Date().toISOString(),
      },
      evidences: [],
    });

    const reportRes = await inject(app, {
      method: "GET",
      url: `/api/research/${parent.id}/report`,
    });
    expect(reportRes.status).toBe(200);
    expect(
      reportRes.json<{ report: { sections: { summary: string } } }>().report
        .sections.summary,
    ).toBe("Test report");

    const claimRes = await inject(app, {
      method: "GET",
      url: "/api/research/claims/clm_1/evidence",
    });
    expect(claimRes.status).toBe(200);
    expect(claimRes.json<{ claim: { id: string } }>().claim.id).toBe("clm_1");

    const followupRes = await inject(app, {
      method: "POST",
      url: `/api/research/${parent.id}/followup`,
      body: { question: "Compare with Blinkit" },
    });
    expect(followupRes.status).toBe(202);

    const deeperRes = await inject(app, {
      method: "POST",
      url: `/api/research/${parent.id}/deeper`,
    });
    expect(deeperRes.status).toBe(202);
  });

  it("filters GET /api/integrations and gates POST /api/integrations/:id/smoke", async () => {
    const { app } = makeTestApp();

    const res = await inject(app, {
      method: "GET",
      url: "/api/integrations?category=quick_commerce&q=blinkit",
    });
    expect(res.status).toBe(200);
    const json = res.json<{
      adapters: unknown[];
      endpoints: Array<{
        id: string;
        reportedByProvider: { successRate30d: number | null } | null;
        measuredByUs: { notEnoughData: boolean };
      }>;
    }>();
    expect(json.adapters.length).toBeGreaterThan(0);
    expect(json.endpoints).toHaveLength(3);
    const blinkitSearch = json.endpoints.find((e) => e.id === "sd.blinkit_search");
    expect(blinkitSearch).toBeDefined();
    expect(blinkitSearch?.reportedByProvider?.successRate30d).toBe(97.72);
    expect(blinkitSearch?.measuredByUs.notEnoughData).toBe(true);

    const singleRes = await inject(app, {
      method: "GET",
      url: "/api/integrations/sd.blinkit_search",
    });
    expect(singleRes.status).toBe(200);

    const drySmoke = await inject(app, {
      method: "POST",
      url: "/api/integrations/sd.blinkit_search/smoke",
      body: {},
    });
    expect(drySmoke.status).toBe(200);
    const dryJson = drySmoke.json<{
      confirmRequired: boolean;
      estimatedCredits: number;
    }>();
    expect(dryJson.confirmRequired).toBe(true);
    expect(dryJson.estimatedCredits).toBe(6);

    const liveSmoke = await inject(app, {
      method: "POST",
      url: "/api/integrations/sd.blinkit_search/smoke",
      body: { confirm: true },
    });
    expect(liveSmoke.status).toBe(503);
    expect(liveSmoke.json<{ error: { code: string } }>().error.code).toBe(
      "ADAPTER_DISABLED",
    );
  });
});
