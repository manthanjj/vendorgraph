import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  q: z.string().min(1),
  format: z.literal("json").default("json"),
  limit: z.number().int().min(1).max(10).default(5),
});

const OutputSchema = z.array(
  z.object({
    place_id: z.number().optional(),
    display_name: z.string(),
    lat: z.string(),
    lon: z.string(),
    type: z.string().optional(),
  }),
);

export const nominatimGeocodeSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "nominatim.geocode",
  name: "OpenStreetMap Nominatim Geocoding",
  provider: "nominatim",
  category: "local",
  capabilities: ["geocode"],
  description:
    "Geocode places via Nominatim (1 req/s app-wide, custom User-Agent, OSM attribution)",
  docsUrl: "https://nominatim.org/release-docs/latest/api/Search/",
  checkedAt: "2026-11-30",
  method: "GET",
  baseUrl: "https://nominatim.openstreetmap.org",
  endpoint: "/search",
  auth: "none",
  input: InputSchema,
  sampleInput: { q: "Jaipur, Rajasthan, India", format: "json", limit: 3 },
  creditCost: () => 0,
  output: OutputSchema,
  normalize: (rows) =>
    rows.map((r) => ({
      kind: "listing",
      title: r.display_name,
      publisher: "OpenStreetMap Nominatim",
      data: {
        placeId: r.place_id,
        lat: r.lat,
        lon: r.lon,
        type: r.type,
        attribution: "© OpenStreetMap contributors",
      },
    })),
  timeoutMs: 15_000,
  maxRetries: 2,
  responseType: "json",
  inScope: true,
};
