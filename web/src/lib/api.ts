import type {
  ApiErrorResponse,
  CreateInvestigationRequest,
  CreateInvestigationResponse,
  CreateResearchRequest,
  CreateResearchResponse,
  FollowupResearchRequest,
  IntegrationsResponse,
} from "@vendorgraph/shared";

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";

export class ApiClientError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const text = await res.text();
  const parsed = text ? (JSON.parse(text) as unknown) : {};

  if (!res.ok) {
    const errBody = parsed as Partial<ApiErrorResponse>;
    throw new ApiClientError(
      errBody.error?.code ?? `HTTP_${res.status}`,
      errBody.error?.message ?? res.statusText,
      res.status,
      errBody.error?.details,
    );
  }

  return parsed as T;
}

export interface ResearchSessionSummary {
  id: string;
  question: string;
  mode: "QUICK" | "STANDARD" | "DEEP";
  budgetCredits: number;
  creditsUsed: number;
  status: string;
  playbookIds: string[];
  location: string | null;
  stopReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchTaskItem {
  id: string;
  capability: string;
  registryId: string;
  status: string;
  round: number;
  skipReason: string | null;
}

export interface ResearchDetailResponse {
  session: ResearchSessionSummary;
  tasks: ResearchTaskItem[];
}

export interface ResearchReportResponse {
  report: {
    id: string;
    sessionId: string;
    version: number;
    sections: Record<string, unknown>;
    createdAt: string;
  };
}

export interface ClaimEvidenceResponse {
  claim: {
    id: string;
    sessionId: string;
    sectionKey: string;
    text: string;
    state: string;
    confidence: number;
    createdAt: string;
  };
  evidences: Array<{
    id: string;
    quote: string | null;
    record: {
      id: string;
      kind: string;
      data: unknown;
      source: {
        id: string;
        url: string;
        title: string | null;
        publisher: string | null;
        publishedAt: string | null;
        retrievedAt: string;
      };
    } | null;
    source: {
      id: string;
      url: string;
      title: string | null;
      publisher: string | null;
      publishedAt: string | null;
      retrievedAt: string;
    } | null;
  }>;
}

export const api = {
  getIntegrations(params?: {
    category?: string;
    maturity?: string;
    q?: string;
  }): Promise<IntegrationsResponse> {
    const qs = new URLSearchParams();
    if (params?.category) qs.set("category", params.category);
    if (params?.maturity) qs.set("maturity", params.maturity);
    if (params?.q) qs.set("q", params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return requestJson<IntegrationsResponse>(`/api/integrations${suffix}`);
  },
  createResearch(
    body: CreateResearchRequest,
  ): Promise<CreateResearchResponse> {
    return requestJson<CreateResearchResponse>("/api/research", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  listResearch(): Promise<{ sessions: ResearchSessionSummary[] }> {
    return requestJson<{ sessions: ResearchSessionSummary[] }>("/api/research");
  },
  getResearch(id: string): Promise<ResearchDetailResponse> {
    return requestJson<ResearchDetailResponse>(`/api/research/${id}`);
  },
  getResearchReport(id: string): Promise<ResearchReportResponse> {
    return requestJson<ResearchReportResponse>(`/api/research/${id}/report`);
  },
  getClaimEvidence(claimId: string): Promise<ClaimEvidenceResponse> {
    return requestJson<ClaimEvidenceResponse>(
      `/api/research/claims/${claimId}/evidence`,
    );
  },
  followupResearch(
    id: string,
    body: FollowupResearchRequest,
  ): Promise<CreateResearchResponse> {
    return requestJson<CreateResearchResponse>(`/api/research/${id}/followup`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  deeperResearch(id: string): Promise<CreateResearchResponse> {
    return requestJson<CreateResearchResponse>(`/api/research/${id}/deeper`, {
      method: "POST",
    });
  },
  createInvestigation(
    body: CreateInvestigationRequest,
  ): Promise<CreateInvestigationResponse> {
    return requestJson<CreateInvestigationResponse>(
      "/api/vendorgraph/investigations",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    );
  },
  listInvestigations(): Promise<{
    investigations: Array<{
      id: string;
      companyId: string;
      status: string;
      stage: string;
      budgetCredits: number;
      creditsUsed: number;
      error: string | null;
      createdAt: string;
    }>;
  }> {
    return requestJson("/api/vendorgraph/investigations");
  },
  getInvestigation(id: string): Promise<{
    investigation: {
      id: string;
      companyId: string;
      status: string;
      stage: string;
      budgetCredits: number;
      creditsUsed: number;
      includeHistory: boolean;
      error: string | null;
      createdAt: string;
    };
    company: { id: string; name: string; domain: string };
    logs: Array<{
      id: string;
      stage: string;
      level: string;
      message: string;
      createdAt: string;
    }>;
    snapshots: Array<{
      id: string;
      pageType: string;
      url: string;
      fetchOk: boolean;
      isArchived: boolean;
      failureReason: string | null;
    }>;
    observationsCount: number;
    relationships: Array<{
      id: string;
      providerId: string;
      providerName: string;
      category: string;
      class: string;
      confidence: number;
      explanation: string;
    }>;
  }> {
    return requestJson(`/api/vendorgraph/investigations/${id}`);
  },
  cancelInvestigation(id: string): Promise<{ ok: boolean; id: string }> {
    return requestJson(`/api/vendorgraph/investigations/${id}/cancel`, {
      method: "POST",
    });
  },
  getCompanies(): Promise<{
    companies: Array<{
      id: string;
      name: string;
      domain: string;
      relationshipCount: number;
      snapshotCount: number;
    }>;
  }> {
    return requestJson("/api/vendorgraph/companies");
  },
  getProviders(): Promise<{
    providers: Array<{
      id: string;
      name: string;
      category: string;
      website: string | null;
    }>;
  }> {
    return requestJson("/api/vendorgraph/providers");
  },
  getGraph(params?: {
    minClass?: string;
    category?: string;
    company?: string;
  }): Promise<{
    nodes: Array<{
      id: string;
      type: "company" | "provider";
      label: string;
      category?: string;
    }>;
    edges: Array<{
      id: string;
      source: string;
      target: string;
      class: string;
      confidence: number;
    }>;
  }> {
    const qs = new URLSearchParams();
    if (params?.minClass) qs.set("minClass", params.minClass);
    if (params?.category) qs.set("category", params.category);
    if (params?.company) qs.set("company", params.company);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return requestJson(`/api/vendorgraph/graph${suffix}`);
  },
  getBlastRadius(
    providerId: string,
    window?: { from?: string; to?: string },
  ): Promise<{
    providerId: string;
    window: { from: string | null; to: string | null };
    totalCompanies: number;
    byClass: Record<
      string,
      Array<{
        companyId: string;
        companyName: string;
        companyDomain: string;
        class: string;
        confidence: number;
        firstObservedAt: string;
        lastObservedAt: string;
        evidenceCount: number;
      }>
    >;
  }> {
    const qs = new URLSearchParams();
    if (window?.from) qs.set("from", window.from);
    if (window?.to) qs.set("to", window.to);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return requestJson(
      `/api/vendorgraph/providers/${providerId}/blast-radius${suffix}`,
    );
  },
  getRelationshipEvidence(relationshipId: string): Promise<{
    relationship: {
      id: string;
      class: string;
      confidence: number;
      ruleUsed: string;
      explanation: string;
      providerName: string;
      category: string;
      companyDomain: string;
    };
    evidences: Array<{
      id: string;
      sourceUrl: string;
      capturedAt: string;
      isArchived: boolean;
      method: string;
      excerpt: string;
      screenshotArtifactId: string | null;
      artifactSha256: string | null;
      apiCall: {
        api: string;
        credits: number;
        durationMs: number;
      } | null;
    }>;
  }> {
    return requestJson(
      `/api/vendorgraph/relationships/${relationshipId}/evidence`,
    );
  },
};
