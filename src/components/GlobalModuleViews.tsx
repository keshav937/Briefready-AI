import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookTemplate,
  Bot,
  CheckCircle2,
  Cpu,
  FileCheck2,
  FlaskConical,
  GitBranch,
  KeyRound,
  MessageSquareMore,
  Plus,
  Radar,
  Shield,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import {
  PROJECT_CATEGORIES,
  type AiStatusSummary,
  type ProjectCategory,
  type ProjectSummary,
  type ProjectTemplate,
  type UserProfile,
} from '../types/briefready';
import type { WorkspaceTab } from './ProjectWorkspace';

interface GlobalProjectNavProps {
  projects: ProjectSummary[];
  onOpenProjectTab: (projectId: string, tab: WorkspaceTab) => void;
}

export const GlobalCopilotView: React.FC<GlobalProjectNavProps> = ({
  projects,
  onOpenProjectTab,
}) => {
  const active = projects.filter((p) => !p.is_archived);
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">AI Project Copilot</h1>
        <p className="text-sm text-slate-600 mt-1">
          Open any project&apos;s contextual AI Copilot to ask next steps, review gaps, or check build readiness.
        </p>
      </div>
      {active.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          No active projects yet. Create a new brief first to chat with AI Project Copilot.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {active.map((p) => (
            <div key={p.id} className="p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                  Readiness {p.readiness?.score?.score ?? 0}/100 ({p.readiness?.score?.band ?? 'Incomplete'}) · {p.status}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenProjectTab(p.id, 'copilot')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 whitespace-nowrap"
              >
                <Bot className="w-3.5 h-3.5" />
                Open Copilot
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const GlobalIntelligenceView: React.FC<GlobalProjectNavProps> = ({
  projects,
  onOpenProjectTab,
}) => {
  const active = projects.filter((p) => !p.is_archived);
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Project Intelligence &amp; Brief DNA</h1>
        <p className="text-sm text-slate-600 mt-1">
          Inspect 0–100 Readiness Scores, Brief DNA fingerprints, unverified assumptions, and 6-agent evaluations across all projects.
        </p>
      </div>
      {active.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          No active projects yet.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {active.map((p) => (
            <div key={p.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  Readiness: {p.readiness?.score?.score ?? 0}/100 · Risk: {p.riskRadar?.overallRiskScore ?? 0}/100 · Assumptions: {p.metrics?.assumptionsCount ?? 0}
                </p>
                {p.briefDna && (
                  <p className="text-xs text-blue-700 font-mono">
                    Brief DNA: {p.briefDna.signatureLabel} ({p.briefDna.fingerprintHash})
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenProjectTab(p.id, 'readiness')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-xl hover:bg-slate-50 whitespace-nowrap"
                >
                  Readiness Score
                </button>
                <button
                  type="button"
                  onClick={() => onOpenProjectTab(p.id, 'source')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 whitespace-nowrap"
                >
                  <Activity className="w-3.5 h-3.5" />
                  Inspect Intelligence
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const GlobalRiskRadarView: React.FC<GlobalProjectNavProps> = ({
  projects,
  onOpenProjectTab,
}) => {
  const active = projects.filter((p) => !p.is_archived);
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">AI Risk Radar Overview</h1>
        <p className="text-sm text-slate-600 mt-1">
          7-axis risk scores across Budget, Deadline, Scope, Technical Dependencies, Missing Information, Approval, and Resources.
        </p>
      </div>
      {active.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          No active projects yet.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {active.map((p) => (
            <div key={p.id} className="p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                  Risk Radar: {p.riskRadar?.overallRiskScore ?? 0}/100 ({p.riskRadar?.overallLevel ?? 'Moderate'}) · Scope Risk Meter: {p.scopeRiskMeter ?? 0}/100
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenProjectTab(p.id, 'risk-radar')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 whitespace-nowrap"
              >
                <Radar className="w-3.5 h-3.5" />
                Open Risk Radar
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const GlobalWhatIfView: React.FC<GlobalProjectNavProps> = ({
  projects,
  onOpenProjectTab,
}) => {
  const active = projects.filter((p) => !p.is_archived);
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">What-If Project Simulator</h1>
        <p className="text-sm text-slate-600 mt-1">
          Test hypothetical budget, timeline, dependency, and scope scenarios without altering official project scope.
        </p>
      </div>
      {active.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          No active projects yet.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {active.map((p) => (
            <div key={p.id} className="p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                  Scope Risk Meter: {p.scopeRiskMeter ?? 0}/100 · {p.status}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenProjectTab(p.id, 'scopeguard')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 whitespace-nowrap"
              >
                <GitBranch className="w-3.5 h-3.5" />
                Open Simulator
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const GlobalHandoffView: React.FC<GlobalProjectNavProps> = ({
  projects,
  onOpenProjectTab,
}) => {
  const active = projects.filter((p) => !p.is_archived);
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Developer Handoff, Proposals &amp; Timelines</h1>
        <p className="text-sm text-slate-600 mt-1">
          Generate one-click engineering handoff packages, editable client proposals, and phased timelines.
        </p>
      </div>
      {active.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          No active projects yet.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {active.map((p) => (
            <div key={p.id} className="p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                  Readiness: {p.readiness?.score?.score ?? 0}/100 · Confirmed Reqs: {p.metrics?.confirmedCount ?? 0}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenProjectTab(p.id, 'documents')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 whitespace-nowrap"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                Open Handoff &amp; Docs
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const GlobalClarificationsView: React.FC<GlobalProjectNavProps> = ({
  projects,
  onOpenProjectTab,
}) => {
  const active = projects.filter((p) => !p.is_archived);
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Clarifications Queue</h1>
        <p className="text-sm text-slate-600 mt-1">
          Open a project&apos;s Clarification Center to review questions, draft client emails, and map answers.
        </p>
      </div>
      {active.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          No active projects yet. Create a new brief to generate client clarification questions.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {active.map((p) => (
            <div key={p.id} className="p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                  {p.metrics?.unansweredCriticalQuestions ?? 0} critical unanswered question(s) · {p.status}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenProjectTab(p.id, 'clarifications')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 whitespace-nowrap"
              >
                <MessageSquareMore className="w-3.5 h-3.5" />
                Open Clarifications
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const GlobalScopeGuardView: React.FC<GlobalProjectNavProps> = ({
  projects,
  onOpenProjectTab,
}) => {
  const active = projects.filter((p) => !p.is_archived);
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">ScopeGuard Risk Overview</h1>
        <p className="text-sm text-slate-600 mt-1">
          Monitor open scope risks, contradictions, What-If simulations, and change impact across your projects.
        </p>
      </div>
      {active.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          No active projects yet.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {active.map((p) => (
            <div key={p.id} className="p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                  {p.metrics?.openRisksCount ?? 0} open risk(s) · {p.metrics?.contradictionsCount ?? 0} contradiction(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenProjectTab(p.id, 'scopeguard')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 whitespace-nowrap"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Open ScopeGuard
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const GlobalQualityLabView: React.FC<GlobalProjectNavProps> = ({
  projects,
  onOpenProjectTab,
}) => {
  const active = projects.filter((p) => !p.is_archived);
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Quality Lab — Brief Auditor</h1>
        <p className="text-sm text-slate-600 mt-1">
          Launch second-stage audits to catch unsupported claims, vague phrasing, and lost original requirements.
        </p>
      </div>
      {active.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          No active projects yet.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {active.map((p) => (
            <div key={p.id} className="p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                <p className="text-xs text-slate-500 mt-1">
                  Readiness: {p.readiness?.status ?? 'NOT READY'} · Version v{p.current_version}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenProjectTab(p.id, 'quality-lab')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 whitespace-nowrap"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                Open Quality Lab
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const GlobalHistoryView: React.FC<GlobalProjectNavProps> = ({
  projects,
  onOpenProjectTab,
}) => {
  const sorted = [...projects].sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
  );
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Project History &amp; Versions</h1>
        <p className="text-sm text-slate-600 mt-1">
          Inspect chronological versions, decision ledgers, and approval records per project.
        </p>
      </div>
      {sorted.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          No project history recorded yet.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {sorted.map((p) => (
            <div key={p.id} className="p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">{p.title}</p>
                <p className="text-xs text-slate-500 font-mono mt-1">
                  Current version: v{p.current_version} · Last modified: {new Date(p.updated_at).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenProjectTab(p.id, 'readiness')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-xl hover:bg-slate-50 whitespace-nowrap"
              >
                View Versions &amp; Ledger
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface TemplatesViewProps {
  templates: ProjectTemplate[];
  onRefresh: () => Promise<void>;
  onUseTemplate: (tpl: ProjectTemplate) => void;
}

export const TemplatesView: React.FC<TemplatesViewProps> = ({
  templates,
  onRefresh,
  onUseTemplate,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ProjectCategory>('Website development');
  const [description, setDescription] = useState('');
  const [sampleRequest, setSampleRequest] = useState('');
  const [checklistText, setChecklistText] = useState('');
  const [saving, setSaving] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !sampleRequest.trim()) return;
    setSaving(true);
    try {
      await api.createTemplate({
        name: name.trim(),
        category,
        description: description.trim(),
        sample_request: sampleRequest.trim(),
        checklist_items: checklistText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setName('');
      setDescription('');
      setSampleRequest('');
      setChecklistText('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Project Templates</h1>
        <p className="text-sm text-slate-600 mt-1">
          Start a new brief from a category template or save your own custom checklist template.
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {templates.map((tpl) => (
          <div key={tpl.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>{tpl.category}</span>
                <span>{tpl.is_system ? 'Built-in Template' : 'Custom Template'}</span>
              </div>
              <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <BookTemplate className="w-4 h-4 text-blue-600 shrink-0" />
                {tpl.name}
              </h3>
              <p className="text-xs text-slate-600">{tpl.description}</p>
              <p className="text-xs text-slate-500 bg-slate-50 p-2.5 rounded-lg border border-slate-200 line-clamp-2">
                {tpl.sample_request}
              </p>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => onUseTemplate(tpl)}
                className="px-3.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
              >
                Use Template
              </button>
              {!tpl.is_system && (
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteTemplate(tpl.id);
                    await onRefresh();
                  }}
                  className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-slate-900">Create Custom Template</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Template name"
            className="px-3 py-2 text-sm border border-slate-300 rounded-xl"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ProjectCategory)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-xl"
          >
            {PROJECT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short template description"
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
        />
        <textarea
          rows={3}
          required
          value={sampleRequest}
          onChange={(e) => setSampleRequest(e.target.value)}
          placeholder="Starter request prompt..."
          className="w-full p-3 text-sm border border-slate-300 rounded-xl"
        />
        <textarea
          rows={2}
          value={checklistText}
          onChange={(e) => setChecklistText(e.target.value)}
          placeholder="Checklist topics (one per line)"
          className="w-full p-3 text-sm border border-slate-300 rounded-xl"
        />
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-xl hover:bg-blue-700"
        >
          <Plus className="w-3.5 h-3.5" />
          Save Template
        </button>
      </form>
    </div>
  );
};

interface SettingsViewProps {
  user: UserProfile;
  onUserChange: (user: UserProfile) => void;
  onAccountDeleted: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  onUserChange,
  onAccountDeleted,
}) => {
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState(user.role);
  const [company, setCompany] = useState(user.company);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [verifCodeInput, setVerifCodeInput] = useState('');
  const [verifPreview, setVerifPreview] = useState<string | null>(null);
  const [newRecoveryCode, setNewRecoveryCode] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [aiStatus, setAiStatus] = useState<AiStatusSummary | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api
      .aiStatus()
      .then((res) => setAiStatus(res.aiStatus))
      .catch(() => {});
  }, []);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Account Settings &amp; AI Configuration</h1>
        <p className="text-sm text-slate-600 mt-1">Manage your profile, security credentials, AI provider health, and data privacy.</p>
      </div>

      {/* AI Provider & Resilience Status (Non-Secret) */}
      {aiStatus && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-900">
              <Cpu className="w-4 h-4 text-blue-600" />
              <h2 className="font-display text-base font-semibold">AI Provider &amp; Fallback Status</h2>
            </div>
            <span className={`font-semibold ${aiStatus.primaryConfigured ? 'text-emerald-700' : 'text-red-700'}`}>
              {aiStatus.primaryConfigured ? 'Server API Key Configured' : 'API Key Missing'}
            </span>
          </div>
          <div className="grid sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <div>
              <p className="text-slate-500">Primary Gemini Model</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">{aiStatus.primaryModel}</p>
            </div>
            <div>
              <p className="text-slate-500">Fallback Gemini Model</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">
                {aiStatus.fallbackGeminiConfigured ? aiStatus.fallbackGeminiModel : 'Disabled'}
              </p>
            </div>
            <div>
              <p className="text-slate-500">External Compatible Fallback</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">
                {aiStatus.externalFallbackConfigured ? aiStatus.externalFallbackModel || 'Configured' : 'Not configured'}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Telemetry (Requests / Errors)</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                {aiStatus.recentUsageCount} calls · {aiStatus.recentErrorCount} errors
              </p>
            </div>
          </div>
          {aiStatus.lastError && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900">
              <strong>Latest Upstream Event ({aiStatus.lastError.code}):</strong> {aiStatus.lastError.message}
            </div>
          )}
        </div>
      )}

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">{msg}</div>
      )}
      {err && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{err}</div>
      )}

      {/* Profile */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          setMsg(null);
          try {
            const res = await api.updateProfile({ name, role, company });
            onUserChange(res.user);
            setMsg('Profile updated.');
          } catch (error) {
            setErr(error instanceof ApiError ? error.message : 'Update failed.');
          }
        }}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <h2 className="font-display text-base font-semibold text-slate-900">Profile Details</h2>
        <div className="grid sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Role</label>
            <input
              type="text"
              required
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Company / Studio</label>
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              disabled
              value={user.email}
              className="w-full px-3 py-2 text-sm bg-slate-50 text-slate-500 border border-slate-200 rounded-xl"
            />
          </div>
        </div>
        <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl">
          Save Profile
        </button>
      </form>

      {/* Email Verification */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">Email Verification</h2>
          <span className={`font-medium ${user.email_verified ? 'text-emerald-700' : 'text-amber-700'}`}>
            {user.email_verified ? 'Verified' : 'Not Verified'}
          </span>
        </div>
        {!user.email_verified && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={async () => {
                const res = await api.requestVerification();
                if (res.verificationCodePreview) setVerifPreview(res.verificationCodePreview);
              }}
              className="px-3.5 py-2 bg-white border border-slate-300 rounded-lg font-medium text-slate-800 hover:bg-slate-50"
            >
              Generate Verification Code
            </button>
            {verifPreview && (
              <p className="text-slate-700">
                Verification code: <code className="font-mono font-semibold">{verifPreview}</code>
              </p>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                value={verifCodeInput}
                onChange={(e) => setVerifCodeInput(e.target.value)}
                placeholder="Enter 6-digit code"
                className="px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
              <button
                type="button"
                onClick={async () => {
                  setErr(null);
                  try {
                    await api.verifyEmail(verifCodeInput);
                    onUserChange({ ...user, email_verified: 1 });
                    setMsg('Email verified.');
                  } catch (error) {
                    setErr(error instanceof ApiError ? error.message : 'Verification failed.');
                  }
                }}
                className="inline-flex items-center gap-1 px-3.5 py-2 bg-emerald-600 text-white rounded-lg font-medium"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Verify
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Password & Recovery Code */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-slate-900">Password &amp; Recovery</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setErr(null);
            setMsg(null);
            try {
              await api.changePassword({ currentPassword, newPassword });
              setCurrentPassword('');
              setNewPassword('');
              setMsg('Password updated.');
            } catch (error) {
              setErr(error instanceof ApiError ? error.message : 'Password change failed.');
            }
          }}
          className="grid sm:grid-cols-3 gap-3 text-xs"
        >
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="px-3 py-2 border border-slate-300 rounded-xl"
          />
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (8+ chars)"
            className="px-3 py-2 border border-slate-300 rounded-xl"
          />
          <button type="submit" className="px-4 py-2 bg-slate-900 text-white font-medium rounded-xl">
            Update Password
          </button>
        </form>

        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-slate-600">Regenerate your offline password recovery code:</span>
          <button
            type="button"
            onClick={async () => {
              const res = await api.regenerateRecoveryCode();
              setNewRecoveryCode(res.recoveryCode);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-medium"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Generate New Recovery Code
          </button>
        </div>
        {newRecoveryCode && (
          <p className="text-xs font-mono bg-slate-50 p-3 rounded-lg border border-slate-200">
            New Recovery Code (save now): <strong>{newRecoveryCode}</strong>
          </p>
        )}
      </div>

      {/* Privacy & Data Isolation */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2 text-xs text-slate-600">
        <div className="flex items-center gap-2 text-slate-900">
          <Shield className="w-4 h-4 text-blue-600" />
          <h2 className="font-display text-base font-semibold">Privacy &amp; Data Protection</h2>
        </div>
        <p>
          All projects, client requests, clarifications, and audit logs are strictly isolated to your authenticated user ID. API keys remain exclusively on the backend server and are never exposed in browser bundles. Pasted client requests are handled as untrusted text.
        </p>
      </div>

      {/* Account Deletion */}
      <div className="bg-white border border-red-200 rounded-xl p-6 space-y-3 text-xs">
        <h2 className="font-display text-base font-semibold text-red-700">Delete Account &amp; All Data</h2>
        <p className="text-slate-600">
          Permanently deletes your account, sessions, projects, versions, and audit history. This cannot be undone.
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            value={deletePassword}
            onChange={(e) => setDeletePassword(e.target.value)}
            placeholder="Confirm with your password"
            className="flex-1 px-3 py-2 border border-slate-300 rounded-xl"
          />
          <button
            type="button"
            onClick={async () => {
              setErr(null);
              try {
                await api.deleteAccount(deletePassword);
                onAccountDeleted();
              } catch (error) {
                setErr(error instanceof ApiError ? error.message : 'Account deletion failed.');
              }
            }}
            className="px-4 py-2 bg-red-600 text-white font-medium rounded-xl hover:bg-red-700 whitespace-nowrap"
          >
            Delete Account Permanently
          </button>
        </div>
      </div>
    </div>
  );
};
