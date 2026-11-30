import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Controls,
  type Edge,
  Handle,
  MiniMap,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  type SimulationNodeDatum,
} from "d3-force";
import {
  Activity,
  BarChart3,
  Bot,
  Box,
  Cloud,
  CreditCard,
  Headphones,
  Key,
  Mail,
  Megaphone,
  MessageSquare,
  ShieldCheck,
  Tag,
  Type,
} from "lucide-react";
import {
  Button,
  EmptyState,
  ErrorBanner,
  Skeleton,
  StateBadge,
} from "../../components/ui";
import { api, ApiClientError } from "../../lib/api";
import { RelationshipEvidenceDrawer } from "./RelationshipEvidenceDrawer";

function CategoryIcon({ category }: { category?: string }) {
  const cls = "w-3.5 h-3.5 shrink-0";
  switch (category) {
    case "PAYMENTS":
      return <CreditCard className={cls} />;
    case "KYC_IDENTITY":
      return <ShieldCheck className={cls} />;
    case "ANALYTICS":
      return <BarChart3 className={cls} />;
    case "TAG_MANAGER":
      return <Tag className={cls} />;
    case "ADVERTISING":
      return <Megaphone className={cls} />;
    case "CUSTOMER_SUPPORT":
      return <Headphones className={cls} />;
    case "MARKETING":
      return <Mail className={cls} />;
    case "CDN_CLOUD":
      return <Cloud className={cls} />;
    case "MONITORING":
      return <Activity className={cls} />;
    case "BOT_PROTECTION":
      return <Bot className={cls} />;
    case "FONTS_MAPS":
      return <Type className={cls} />;
    case "COMMUNICATIONS":
      return <MessageSquare className={cls} />;
    case "AUTH":
      return <Key className={cls} />;
    default:
      return <Box className={cls} />;
  }
}

function CompanyNode({ data }: NodeProps) {
  const label = String(data.label ?? "");
  const dimmed = Boolean(data.dimmed);
  return (
    <div
      className={`px-2.5 py-1.5 rounded-sm border-2 border-indigo-500 bg-zinc-950 text-zinc-100 text-xs font-mono ${
        dimmed ? "opacity-25" : "opacity-100"
      }`}
    >
      <Handle type="source" position={Position.Right} className="opacity-0" />
      <Handle type="target" position={Position.Left} className="opacity-0" />
      {label}
    </div>
  );
}

function ProviderNode({ data }: NodeProps) {
  const label = String(data.label ?? "");
  const category = typeof data.category === "string" ? data.category : undefined;
  const dimmed = Boolean(data.dimmed);
  return (
    <div
      className={`px-2.5 py-1.5 rounded-full border border-zinc-600 bg-zinc-900 text-zinc-200 text-xs flex items-center gap-1.5 ${
        dimmed ? "opacity-25" : "opacity-100"
      }`}
    >
      <Handle type="target" position={Position.Left} className="opacity-0" />
      <Handle type="source" position={Position.Right} className="opacity-0" />
      <CategoryIcon category={category} />
      <span className="truncate max-w-[130px]">{label}</span>
    </div>
  );
}

const NODE_TYPES = {
  companyNode: CompanyNode,
  providerNode: ProviderNode,
};

function edgeStyleForClass(relClass: string): {
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string;
} {
  switch (relClass) {
    case "OBSERVED_TECHNICAL":
      return { stroke: "#34d399", strokeWidth: 2 };
    case "OBSERVED_DNS":
      return { stroke: "#38bdf8", strokeWidth: 1 };
    case "REPORTED":
      return { stroke: "#818cf8", strokeWidth: 1.5, strokeDasharray: "6 3" };
    case "HIRING_SIGNAL":
      return { stroke: "#fbbf24", strokeWidth: 1.5, strokeDasharray: "2 3" };
    case "INFERRED":
      return { stroke: "#f59e0b", strokeWidth: 1, strokeDasharray: "4 4" };
    default:
      return { stroke: "#71717a", strokeWidth: 1, strokeDasharray: "2 4" };
  }
}

const TIER_RINGS = [
  "OBSERVED_TECHNICAL",
  "OBSERVED_DNS",
  "REPORTED",
  "HIRING_SIGNAL",
  "INFERRED",
  "CANDIDATE",
] as const;

export function GraphPage() {
  const [mode, setMode] = useState<"industry" | "blast">("industry");
  const [minClass, setMinClass] = useState("OBSERVED");
  const [category, setCategory] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [companies, setCompanies] = useState<
    Array<{ id: string; domain: string }>
  >([]);
  const [providers, setProviders] = useState<
    Array<{ id: string; name: string; category: string }>
  >([]);

  const [graphData, setGraphData] = useState<Awaited<
    ReturnType<typeof api.getGraph>
  > | null>(null);
  const [loadingGraph, setLoadingGraph] = useState(true);
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null,
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedRelId, setSelectedRelId] = useState<string | null>(null);

  // Blast radius state
  const [providerQuery, setProviderQuery] = useState("");
  const [selectedProviderId, setSelectedProviderId] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [blastResult, setBlastResult] = useState<Awaited<
    ReturnType<typeof api.getBlastRadius>
  > | null>(null);
  const [loadingBlast, setLoadingBlast] = useState(false);

  useEffect(() => {
    void api.getCompanies().then((r) => setCompanies(r.companies)).catch(() => {});
    void api.getProviders().then((r) => setProviders(r.providers)).catch(() => {});
  }, []);

  const loadGraph = useCallback(async () => {
    setLoadingGraph(true);
    setError(null);
    try {
      const res = await api.getGraph({
        minClass,
        category: category || undefined,
        company: companyFilter || undefined,
      });
      setGraphData(res);
      setSelectedNodeId(null);
    } catch (err) {
      setError({
        code: err instanceof ApiClientError ? err.code : undefined,
        message: err instanceof Error ? err.message : "Failed to load graph",
      });
    } finally {
      setLoadingGraph(false);
    }
  }, [minClass, category, companyFilter]);

  useEffect(() => {
    if (mode === "industry") {
      void loadGraph();
    }
  }, [mode, loadGraph]);

  const loadBlastRadius = useCallback(async () => {
    if (!selectedProviderId) return;
    setLoadingBlast(true);
    setError(null);
    try {
      const res = await api.getBlastRadius(selectedProviderId, {
        from: fromDate || undefined,
        to: toDate || undefined,
      });
      setBlastResult(res);
    } catch (err) {
      setError({
        code: err instanceof ApiClientError ? err.code : undefined,
        message:
          err instanceof Error ? err.message : "Failed to load blast radius",
      });
    } finally {
      setLoadingBlast(false);
    }
  }, [selectedProviderId, fromDate, toDate]);

  useEffect(() => {
    if (mode === "blast" && selectedProviderId) {
      void loadBlastRadius();
    }
  }, [mode, selectedProviderId, loadBlastRadius]);

  // Compute d3-force layout once per filter change
  const { flowNodes, flowEdges } = useMemo(() => {
    if (!graphData || graphData.nodes.length === 0) {
      return { flowNodes: [] as Node[], flowEdges: [] as Edge[] };
    }

    type SimNode = SimulationNodeDatum & {
      id: string;
      kind: "company" | "provider";
      label: string;
      category?: string;
    };

    const simNodes: SimNode[] = graphData.nodes.map((n, i) => ({
      id: n.id,
      kind: n.type,
      label: n.label,
      category: n.category,
      x: Math.cos(i) * 200,
      y: Math.sin(i) * 200,
    }));

    const simLinks = graphData.edges.map((e) => ({
      source: e.source,
      target: e.target,
    }));

    const sim = forceSimulation<SimNode>(simNodes)
      .force(
        "link",
        forceLink<SimNode, { source: string; target: string }>(simLinks)
          .id((d) => d.id)
          .distance(140),
      )
      .force("charge", forceManyBody().strength(-260))
      .force("collide", forceCollide(48))
      .force("center", forceCenter(360, 240))
      .stop();

    for (let i = 0; i < 150; i++) {
      sim.tick();
    }

    const neighbourSet = new Set<string>();
    if (selectedNodeId) {
      neighbourSet.add(selectedNodeId);
      for (const e of graphData.edges) {
        if (e.source === selectedNodeId) neighbourSet.add(e.target);
        if (e.target === selectedNodeId) neighbourSet.add(e.source);
      }
    }

    const nodes: Node[] = simNodes.map((n) => ({
      id: n.id,
      type: n.kind === "company" ? "companyNode" : "providerNode",
      position: { x: n.x ?? 0, y: n.y ?? 0 },
      data: {
        label: n.label,
        category: n.category,
        dimmed: selectedNodeId ? !neighbourSet.has(n.id) : false,
      },
    }));

    const edges: Edge[] = graphData.edges.map((e) => {
      const dimmed =
        selectedNodeId &&
        e.source !== selectedNodeId &&
        e.target !== selectedNodeId;
      const st = edgeStyleForClass(e.class);
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        style: {
          ...st,
          opacity: dimmed ? 0.15 : 0.9,
        },
      };
    });

    return { flowNodes: nodes, flowEdges: edges };
  }, [graphData, selectedNodeId]);

  const matchingProviders = useMemo(() => {
    const q = providerQuery.trim().toLowerCase();
    if (!q) return providers;
    return providers.filter((p) => p.name.toLowerCase().includes(q));
  }, [providers, providerQuery]);

  const selectedProvider = providers.find((p) => p.id === selectedProviderId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-zinc-100">
            Company & Vendor — Dependency Graph
          </h1>
          <p className="text-xs text-zinc-400">
            Cross-company web supply chain and provider blast radius replay.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link to="/vendorgraph">
            <Button variant="secondary">Investigate</Button>
          </Link>
          <div className="inline-flex border border-zinc-800 rounded overflow-hidden">
            <button
              type="button"
              onClick={() => setMode("industry")}
              className={`px-3 py-1.5 text-xs font-medium ${
                mode === "industry"
                  ? "bg-indigo-600 text-white"
                  : "bg-zinc-950 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Industry
            </button>
            <button
              type="button"
              onClick={() => setMode("blast")}
              className={`px-3 py-1.5 text-xs font-medium ${
                mode === "blast"
                  ? "bg-indigo-600 text-white"
                  : "bg-zinc-950 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Blast radius
            </button>
          </div>
        </div>
      </div>

      {error ? (
        <ErrorBanner code={error.code} message={error.message} />
      ) : null}

      {mode === "industry" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <select
              value={minClass}
              onChange={(e) => setMinClass(e.target.value)}
              className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200"
            >
              <option value="OBSERVED">Min tier: Observed</option>
              <option value="ALL">Min tier: All (incl. Candidate)</option>
            </select>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200"
            >
              <option value="">All categories</option>
              <option value="PAYMENTS">PAYMENTS</option>
              <option value="KYC_IDENTITY">KYC_IDENTITY</option>
              <option value="ANALYTICS">ANALYTICS</option>
              <option value="TAG_MANAGER">TAG_MANAGER</option>
              <option value="ADVERTISING">ADVERTISING</option>
              <option value="CUSTOMER_SUPPORT">CUSTOMER_SUPPORT</option>
              <option value="MARKETING">MARKETING</option>
              <option value="CDN_CLOUD">CDN_CLOUD</option>
              <option value="MONITORING">MONITORING</option>
              <option value="BOT_PROTECTION">BOT_PROTECTION</option>
              <option value="FONTS_MAPS">FONTS_MAPS</option>
            </select>
            <select
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
              className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200"
            >
              <option value="">All companies</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.domain}
                </option>
              ))}
            </select>
          </div>

          {loadingGraph ? (
            <Skeleton className="h-[480px] w-full" />
          ) : flowNodes.length === 0 ? (
            <EmptyState
              title="No graph relationships yet"
              description="Investigate one or more companies to populate the industry dependency graph."
              action={
                <Link to="/vendorgraph">
                  <Button>Investigate a company</Button>
                </Link>
              }
            />
          ) : (
            <div className="h-[520px] border border-zinc-800 rounded bg-zinc-950">
              <ReactFlow
                nodes={flowNodes}
                edges={flowEdges}
                nodeTypes={NODE_TYPES}
                onNodeClick={(_e, node) =>
                  setSelectedNodeId((prev) =>
                    prev === node.id ? null : node.id,
                  )
                }
                onEdgeClick={(_e, edge) => setSelectedRelId(edge.id)}
                fitView
              >
                <Controls />
                <MiniMap
                  nodeColor="#3f3f46"
                  maskColor="rgba(9, 9, 11, 0.7)"
                />
              </ReactFlow>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="border border-zinc-800 bg-zinc-900/20 rounded p-3 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label
                htmlFor="blast-provider-q"
                className="block text-xs text-zinc-400 mb-1"
              >
                Search provider
              </label>
              <input
                id="blast-provider-q"
                type="text"
                value={providerQuery}
                onChange={(e) => setProviderQuery(e.target.value)}
                placeholder="e.g., Cloudflare, polyfill.io..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600"
              />
            </div>
            <div className="min-w-[200px]">
              <label
                htmlFor="blast-provider-sel"
                className="block text-xs text-zinc-400 mb-1"
              >
                Provider
              </label>
              <select
                id="blast-provider-sel"
                value={selectedProviderId}
                onChange={(e) => setSelectedProviderId(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200"
              >
                <option value="">Select provider...</option>
                {matchingProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="blast-from"
                className="block text-xs text-zinc-400 mb-1"
              >
                From
              </label>
              <input
                id="blast-from"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs font-mono text-zinc-200"
              />
            </div>
            <div>
              <label
                htmlFor="blast-to"
                className="block text-xs text-zinc-400 mb-1"
              >
                To
              </label>
              <input
                id="blast-to"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs font-mono text-zinc-200"
              />
            </div>
          </div>

          {!selectedProviderId ? (
            <EmptyState
              title="Select a provider"
              description="Choose a provider above to inspect its blast radius across investigated companies."
            />
          ) : loadingBlast ? (
            <Skeleton className="h-80 w-full" />
          ) : blastResult ? (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-4">
              {/* Hand-written radial SVG layout */}
              <div className="border border-zinc-800 bg-zinc-950 rounded p-4 flex flex-col items-center justify-center">
                <div className="w-full flex items-center justify-between mb-2">
                  <span className="text-xs font-mono text-zinc-400">
                    Affected companies: {blastResult.totalCompanies}
                  </span>
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 border border-amber-700 bg-amber-950/40 text-amber-300 rounded">
                    Scenario
                  </span>
                </div>
                <svg
                  viewBox="0 0 420 420"
                  className="w-full max-w-[420px] h-auto"
                  role="img"
                  aria-label="Provider blast radius radial diagram"
                >
                  {TIER_RINGS.map((tier, idx) => {
                    const radius = 55 + idx * 26;
                    const hits = blastResult.byClass[tier] ?? [];
                    return (
                      <g key={tier}>
                        <circle
                          cx={210}
                          cy={210}
                          r={radius}
                          fill="none"
                          stroke="#27272a"
                          strokeWidth={1}
                        />
                        {hits.map((h, hIdx) => {
                          const angle =
                            (2 * Math.PI * hIdx) / Math.max(1, hits.length) -
                            Math.PI / 2;
                          const x = 210 + radius * Math.cos(angle);
                          const y = 210 + radius * Math.sin(angle);
                          return (
                            <g key={h.companyId}>
                              <line
                                x1={210}
                                y1={210}
                                x2={x}
                                y2={y}
                                stroke="#3f3f46"
                                strokeWidth={1}
                              />
                              <circle cx={x} cy={y} r={5} fill="#818cf8" />
                              <text
                                x={x + 8}
                                y={y + 3}
                                fill="#e4e4e7"
                                fontSize="9"
                                fontFamily="monospace"
                              >
                                {h.companyDomain}
                              </text>
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}
                  <circle cx={210} cy={210} r={18} fill="#4f46e5" />
                  <text
                    x={210}
                    y={213}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="9"
                    fontFamily="monospace"
                  >
                    {(selectedProvider?.name ?? "Provider").slice(0, 10)}
                  </text>
                </svg>
              </div>

              {/* Side table */}
              <div className="border border-zinc-800 rounded p-3 space-y-2">
                <div className="text-xs font-mono uppercase tracking-wider text-zinc-400">
                  Impacted Companies ({blastResult.totalCompanies})
                </div>
                {blastResult.totalCompanies === 0 ? (
                  <p className="text-xs text-zinc-500">
                    No companies observed for this provider in the selected
                    window.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {Object.entries(blastResult.byClass).map(([cls, hits]) =>
                      hits.map((h) => (
                        <div
                          key={`${cls}-${h.companyId}`}
                          className="border border-zinc-800 bg-zinc-950 rounded p-2 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-zinc-100">
                              {h.companyDomain}
                            </span>
                            <StateBadge state={cls} />
                          </div>
                          <div className="text-[10px] font-mono text-zinc-500">
                            evidence: {h.evidenceCount} ·{" "}
                            {new Date(h.firstObservedAt).toLocaleDateString()} –{" "}
                            {new Date(h.lastObservedAt).toLocaleDateString()}
                          </div>
                        </div>
                      )),
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      <RelationshipEvidenceDrawer
        relationshipId={selectedRelId}
        onClose={() => setSelectedRelId(null)}
      />
    </div>
  );
}
