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
  EvidenceLabel,
  Field,
  InlineAlert,
  Input,
  List,
  PageHeader,
  Row,
  SegmentedControl,
  Select,
  Skeleton,
  StatusDot,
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
      className={`px-2.5 py-1.5 rounded-md border border-border-strong bg-surface text-text text-[12px] font-mono ${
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
      className={`px-3 py-1.5 rounded-full border border-accent bg-surface text-text text-[12px] flex items-center gap-1.5 ${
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
      return { stroke: "var(--success)", strokeWidth: 2 };
    case "OBSERVED_DNS":
      return { stroke: "var(--info)", strokeWidth: 1.25 };
    case "REPORTED":
      return { stroke: "var(--accent)", strokeWidth: 1.5, strokeDasharray: "6 3" };
    case "HIRING_SIGNAL":
      return { stroke: "var(--warning)", strokeWidth: 1.5, strokeDasharray: "2 3" };
    case "INFERRED":
      return { stroke: "var(--warning)", strokeWidth: 1, strokeDasharray: "4 4" };
    default:
      return { stroke: "var(--text-3)", strokeWidth: 1, strokeDasharray: "2 4" };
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
    <div className="max-w-[1200px] mx-auto space-y-6">
      <PageHeader
        title="Supply Chain Graph"
        description="Cross-company web supply chain and provider blast radius replay."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/vendorgraph">
              <Button variant="secondary" size="sm">
                Investigate
              </Button>
            </Link>
            <SegmentedControl
              aria-label="Graph mode"
              value={mode}
              onChange={setMode}
              options={[
                { value: "industry", label: "Industry" },
                { value: "blast", label: "Blast radius" },
              ]}
            />
          </div>
        }
      />

      {error ? (
        <InlineAlert tone="danger" code={error.code} message={error.message} />
      ) : null}

      {mode === "industry" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-2xl">
            <Field label="Minimum tier" htmlFor="graph-min-tier">
              <Select
                id="graph-min-tier"
                value={minClass}
                onChange={(e) => setMinClass(e.target.value)}
              >
                <option value="OBSERVED">Observed</option>
                <option value="ALL">All (incl. Candidate)</option>
              </Select>
            </Field>
            <Field label="Category" htmlFor="graph-category">
              <Select
                id="graph-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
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
              </Select>
            </Field>
            <Field label="Company" htmlFor="graph-company">
              <Select
                id="graph-company"
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value)}
              >
                <option value="">All companies</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.domain}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {loadingGraph ? (
            <Skeleton className="h-[520px] w-full" />
          ) : flowNodes.length === 0 ? (
            <EmptyState
              title="No graph relationships yet"
              description="Investigate one or more companies to populate the industry dependency graph."
              action={
                <Link to="/vendorgraph">
                  <Button variant="primary" size="sm">
                    Investigate a company
                  </Button>
                </Link>
              }
            />
          ) : (
            <div className="relative h-[560px] -mx-4 md:-mx-8 border-y border-border bg-bg">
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
                  nodeColor="var(--border-strong)"
                  maskColor="var(--bg)"
                />
              </ReactFlow>

              {/* Floating legend */}
              <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-3 px-3 py-2 rounded-lg bg-surface border border-border shadow-float text-[12px] text-text-2">
                <span className="inline-flex items-center gap-1.5">
                  <StatusDot tone="success" />
                  Observed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <StatusDot tone="info" />
                  DNS
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <StatusDot tone="accent" />
                  Reported
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <StatusDot tone="warning" />
                  Inferred
                </span>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <Field label="Search provider" htmlFor="blast-provider-q">
              <Input
                id="blast-provider-q"
                type="text"
                value={providerQuery}
                onChange={(e) => setProviderQuery(e.target.value)}
                placeholder="e.g., Cloudflare, polyfill.io..."
              />
            </Field>
            <Field label="Provider" htmlFor="blast-provider-sel">
              <Select
                id="blast-provider-sel"
                value={selectedProviderId}
                onChange={(e) => setSelectedProviderId(e.target.value)}
              >
                <option value="">Select provider...</option>
                {matchingProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="From" htmlFor="blast-from">
              <Input
                id="blast-from"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="font-mono"
              />
            </Field>
            <Field label="To" htmlFor="blast-to">
              <Input
                id="blast-to"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="font-mono"
              />
            </Field>
          </div>

          {!selectedProviderId ? (
            <EmptyState
              title="Select a provider"
              description="Choose a provider above to inspect its blast radius across investigated companies."
            />
          ) : loadingBlast ? (
            <Skeleton className="h-80 w-full" />
          ) : blastResult ? (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-8 items-start">
              {/* Hand-written radial SVG layout */}
              <div className="py-4 flex flex-col items-center justify-center">
                <div className="w-full flex items-center justify-between mb-4">
                  <span className="text-[13px] font-mono text-text-2 tabular-nums">
                    Affected companies: {blastResult.totalCompanies}
                  </span>
                  <span className="text-[12px] font-mono text-warning">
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
                          stroke="var(--border)"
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
                                stroke="var(--border-strong)"
                                strokeWidth={1}
                              />
                              <circle cx={x} cy={y} r={5} fill="var(--accent)" />
                              <text
                                x={x + 8}
                                y={y + 3}
                                fill="var(--text)"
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
                  <circle cx={210} cy={210} r={18} fill="var(--accent)" />
                  <text
                    x={210}
                    y={213}
                    textAnchor="middle"
                    fill="var(--accent-fg)"
                    fontSize="9"
                    fontFamily="monospace"
                  >
                    {(selectedProvider?.name ?? "Provider").slice(0, 10)}
                  </text>
                </svg>
              </div>

              {/* Side list */}
              <div className="space-y-3 border-t lg:border-t-0 lg:border-l border-border pt-6 lg:pt-0 lg:pl-6">
                <div className="text-[12px] leading-4 font-medium uppercase tracking-[0.06em] text-text-3">
                  Impacted companies ({blastResult.totalCompanies})
                </div>
                {blastResult.totalCompanies === 0 ? (
                  <p className="text-[13px] text-text-3">
                    No companies observed for this provider in the selected
                    window.
                  </p>
                ) : (
                  <List>
                    {Object.entries(blastResult.byClass).map(([cls, hits]) =>
                      hits.map((h) => (
                        <Row
                          key={`${cls}-${h.companyId}`}
                          trailing={<EvidenceLabel state={cls} />}
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-[13px] text-text truncate">
                              {h.companyDomain}
                            </div>
                            <div className="text-[12px] font-mono text-text-3 tabular-nums">
                              {h.evidenceCount} evidence ·{" "}
                              {new Date(h.firstObservedAt).toLocaleDateString()} –{" "}
                              {new Date(h.lastObservedAt).toLocaleDateString()}
                            </div>
                          </div>
                        </Row>
                      )),
                    )}
                  </List>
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
