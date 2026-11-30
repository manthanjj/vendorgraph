import { z } from "zod";
import {
  buildWaybackRawUrl,
  WaybackCdxParamsSchema,
} from "../../../integrations/wayback/cdx.js";
import type { ApiSpec } from "../../types.js";

const WaybackRawArraySchema = z.array(z.array(z.string()));

export const waybackCdxSpec: ApiSpec<
  z.input<typeof WaybackCdxParamsSchema>,
  z.infer<typeof WaybackRawArraySchema>
> = {
  id: "wayback.cdx",
  name: "Wayback Machine CDX API",
  provider: "wayback",
  category: "web",
  capabilities: ["archive_index"],
  description: "Query Internet Archive CDX index for historical 200 OK captures",
  docsUrl: "https://archive.org/developers/wayback-cdx-server.html",
  checkedAt: "2026-11-30",
  method: "GET",
  baseUrl: "https://web.archive.org",
  endpoint: "/cdx/search/cdx",
  auth: "none",
  input: WaybackCdxParamsSchema,
  sampleInput: { url: "example.com", limit: 3 },
  creditCost: () => 0,
  output: WaybackRawArraySchema,
  normalize: (rows) =>
    rows
      .filter((r, idx) => r.length >= 4 && !(idx === 0 && r[0] === "timestamp"))
      .map((r) => ({
        kind: "page" as const,
        url: buildWaybackRawUrl(String(r[0]), String(r[1])),
        publishedAt: String(r[0]),
        data: {
          timestamp: r[0],
          original: r[1],
          statuscode: r[2],
          digest: r[3],
        },
      })),
  timeoutMs: 30_000,
  maxRetries: 3,
  responseType: "json",
  inScope: true,
};
