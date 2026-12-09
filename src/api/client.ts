import type {
  AiStatusSummary,
  ClientProposalDraft,
  CopilotMessage,
  DashboardActivityEntry,
  FullProject,
  ProjectCategory,
  ProjectState,
  ProjectStatus,
  ProjectSummary,
  ProjectTemplate,
  ProjectTimelinePlan,
  UserProfile,
} from '../types/briefready';

let memoryToken: string | null = null;

export function setInMemoryToken(token: string | null): void {
  memoryToken = token;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'BriefReady',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status,
      typeof data.code === 'string' ? data.code : undefined
    );
  }

  return data as T;
}

export interface DashboardIntelligenceSummary {
  totalProjects: number;
  averageReadinessScore: number;
  readyToStartCount: number;
  needsClarificationCount: number;
  highRiskCount: number;
  pendingClientDecisions: number;
  statusDistribution: Record<string, number>;
}

export const api = {
  health: () => request<{ status: string; aiConfigured: boolean; aiStatus?: AiStatusSummary }>('/api/health'),
  aiStatus: () => request<{ aiStatus: AiStatusSummary }>('/api/ai/status'),

  // Auth
  register: (payload: { email: string; name: string; password: string; role?: string; company?: string }) =>
    request<{ user: UserProfile; token: string; recoveryCode: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ user: UserProfile; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<{ user: UserProfile }>('/api/auth/me'),

  updateProfile: (payload: { name: string; role: string; company: string }) =>
    request<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  requestVerification: () =>
    request<{ message: string; verificationCodePreview?: string }>('/api/auth/request-verification', {
      method: 'POST',
    }),

  verifyEmail: (code: string) =>
    request<{ email_verified: number }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  regenerateRecoveryCode: () =>
    request<{ recoveryCode: string }>('/api/auth/regenerate-recovery-code', {
      method: 'POST',
    }),

  forgotPassword: (email: string) =>
    request<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (payload: { email: string; tokenOrRecoveryCode: string; newPassword: string }) =>
    request<{ ok: boolean }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteAccount: (password: string) =>
    request<{ ok: boolean }>('/api/auth/account', {
      method: 'DELETE',
      body: JSON.stringify({ password }),
    }),

  // Templates
  listTemplates: () => request<{ templates: ProjectTemplate[] }>('/api/templates'),

  createTemplate: (payload: {
    name: string;
    category: ProjectCategory;
    description: string;
    sample_request: string;
    checklist_items: string[];
  }) =>
    request<{ id: string }>('/api/templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteTemplate: (id: string) =>
    request<{ ok: boolean }>(`/api/templates/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Projects
  listProjects: () =>
    request<{
      projects: ProjectSummary[];
      recentActivity?: DashboardActivityEntry[];
      intelligenceSummary?: DashboardIntelligenceSummary;
    }>('/api/projects'),

  createProject: (payload: {
    title?: string;
    category?: ProjectCategory;
    original_request: string;
    language?: string;
    notes?: string;
  }) =>
    request<{ project: FullProject }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getProject: (id: string) => request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}`),

  updateProject: (
    id: string,
    payload: {
      title?: string;
      category?: ProjectCategory;
      status?: ProjectStatus;
      is_archived?: number;
      language?: string;
      freelancer_interpretation?: string;
      notes?: string;
      state?: ProjectState;
      saveVersionLabel?: string;
      activityMessage?: string;
    }
  ) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  duplicateProject: (id: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST',
    }),

  deleteProject: (id: string) =>
    request<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  restoreVersion: (id: string, versionId: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/restore-version`, {
      method: 'POST',
      body: JSON.stringify({ versionId }),
    }),

  freezeScope: (id: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/freeze`, { method: 'POST' }),

  getScopeDrift: (id: string) =>
    request<{
      drift: {
        hasFrozenBaseline: boolean;
        addedRequirements: string[];
        removedRequirements: string[];
        modifiedRequirements: string[];
        deliverableChanges: string[];
      };
      frozenAt: string | null;
    }>(`/api/projects/${encodeURIComponent(id)}/drift`),

  recordApproval: (
    id: string,
    payload: { approvingParty: string; role: string; notes?: string; status: 'Approved' | 'Conditionally Approved' | 'Revoked' }
  ) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/approvals`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // AI Operations
  analyzeProject: (
    id: string,
    payload?: { preferredCategory?: ProjectCategory; targetBriefLanguage?: string; bypassCache?: boolean }
  ) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/analyze`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),

  runAudit: (id: string, includeAi = true) =>
    request<{ project: FullProject; aiNotice: string | null }>(
      `/api/projects/${encodeURIComponent(id)}/ai/audit`,
      {
        method: 'POST',
        body: JSON.stringify({ includeAi }),
      }
    ),

  mapClientResponse: (id: string, payload: { questionId: string; responseText: string }) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/map-response`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  applyResponseProposal: (id: string, payload: { proposalId: string; action: 'apply' | 'reject' }) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/apply-response-proposal`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runWhatIf: (id: string, scenario: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/what-if`, {
      method: 'POST',
      body: JSON.stringify({ scenario }),
    }),

  analyzeScopeChange: (id: string, changeRequestText: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/scope-change`, {
      method: 'POST',
      body: JSON.stringify({ changeRequestText }),
    }),

  applyScopeChange: (id: string, payload: { changeId: string; action: 'apply' | 'reject' }) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/apply-scope-change`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateMessage: (id: string, payload: { messageType: string; tone: 'Professional' | 'Friendly' | 'Formal' | 'Concise' }) =>
    request<{ message: string }>(`/api/projects/${encodeURIComponent(id)}/ai/message`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  analyzeExpectations: (id: string, freelancerInterpretation: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/expectations`, {
      method: 'POST',
      body: JSON.stringify({ freelancerInterpretation }),
    }),

  translateBrief: (id: string, targetLanguage: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/translate`, {
      method: 'POST',
      body: JSON.stringify({ targetLanguage }),
    }),

  generateDocument: (
    id: string,
    docType: 'Kickoff Checklist' | 'Handover Document' | 'Client Proposal' | 'Closure Report'
  ) =>
    request<{ docType: string; content: string }>(`/api/projects/${encodeURIComponent(id)}/ai/document`, {
      method: 'POST',
      body: JSON.stringify({ docType }),
    }),

  // New Intelligence Endpoints
  getCopilotMessages: (id: string) =>
    request<{ messages: CopilotMessage[] }>(`/api/projects/${encodeURIComponent(id)}/ai/copilot`),

  askCopilot: (id: string, question: string) =>
    request<{ messages: CopilotMessage[]; project: FullProject }>(
      `/api/projects/${encodeURIComponent(id)}/ai/copilot`,
      { method: 'POST', body: JSON.stringify({ question }) }
    ),

  runMultiAgentReview: (id: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/multi-agent`, {
      method: 'POST',
    }),

  analyzeChangeImpact: (id: string, updatedRequestText: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/change-impact`, {
      method: 'POST',
      body: JSON.stringify({ updatedRequestText }),
    }),

  sendClientSimTurn: (id: string, payload: { focusTopic: string; message: string; reset?: boolean }) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/client-sim`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateClientSimReport: (id: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/client-sim/report`, {
      method: 'POST',
    }),

  generateDefinitionOfDone: (id: string, requirementId: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/definition-of-done`, {
      method: 'POST',
      body: JSON.stringify({ requirementId }),
    }),

  extractMeetingNotes: (id: string, rawNotes: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/meeting-notes`, {
      method: 'POST',
      body: JSON.stringify({ rawNotes }),
    }),

  applyMeetingNotes: (id: string, payload: { extractionId: string; action: 'apply' | 'discard' }) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/apply-meeting-notes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateProposal: (id: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/proposal`, {
      method: 'POST',
    }),

  saveProposal: (id: string, proposal: ClientProposalDraft) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/proposal`, {
      method: 'PATCH',
      body: JSON.stringify({ proposal }),
    }),

  generateTimeline: (id: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/timeline`, {
      method: 'POST',
    }),

  saveTimeline: (id: string, timeline: ProjectTimelinePlan) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/timeline`, {
      method: 'PATCH',
      body: JSON.stringify({ timeline }),
    }),

  generateHandoff: (id: string) =>
    request<{ project: FullProject }>(`/api/projects/${encodeURIComponent(id)}/ai/handoff`, {
      method: 'POST',
    }),
};

