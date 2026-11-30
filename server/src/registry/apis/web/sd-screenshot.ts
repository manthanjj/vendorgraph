import { z } from "zod";
import { ScreenshotParamsSchema } from "../../../integrations/scrapingdog/screenshot.js";
import type { ApiSpec } from "../../types.js";

export const sdScreenshotSpec: ApiSpec<
  z.input<typeof ScreenshotParamsSchema>,
  Buffer
> = {
  id: "sd.screenshot",
  name: "Scrapingdog Screenshot API",
  provider: "scrapingdog",
  category: "web",
  capabilities: ["screenshot"],
  description: "Capture a rendered browser screenshot of a web page",
  docsUrl: "https://docs.scrapingdog.com/screenshot-api",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/screenshot",
  auth: "query_api_key",
  input: ScreenshotParamsSchema,
  sampleInput: { url: "https://example.com", fullPage: false },
  creditCost: () => 5,
  output: z.instanceof(Buffer),
  normalize: (buf, ctx) => [
    {
      kind: "image",
      data: { bytes: buf.byteLength },
      publishedAt: ctx.retrievedAt.toISOString(),
    },
  ],
  timeoutMs: 60_000,
  maxRetries: 3,
  responseType: "binary",
  inScope: true,
};
