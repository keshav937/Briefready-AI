import React, { useState } from 'react';
import { ArrowLeft, StickyNote } from 'lucide-react';
import { api, ApiError } from '../api/client';
import {
  PROJECT_CATEGORIES,
  type FullProject,
  type ProjectCategory,
  type ProjectState,
  type ProjectStatus,
} from '../types/briefready';
import { ChangeImpactTab } from './workspace/ChangeImpactTab';
import { ClarificationsTab } from './workspace/ClarificationsTab';
import { CopilotTab } from './workspace/CopilotTab';
import { EditableBriefTab } from './workspace/EditableBriefTab';
import { ProjectDocumentsTab } from './workspace/ProjectDocumentsTab';
import { QualityLabTab } from './workspace/QualityLabTab';
import { ReadinessAndApprovalTab } from './workspace/ReadinessAndApprovalTab';
import { RiskRadarTab } from './workspace/RiskRadarTab';
import { ScopeGuardTab } from './workspace/ScopeGuardTab';
import { SourceAndIntelligenceTab } from './workspace/SourceAndIntelligenceTab';

export type WorkspaceTab =
  | 'source'
  | 'brief'
  | 'clarifications'
  | 'scopeguard'
  | 'risk-radar'
  | 'change-impact'
  | 'quality-lab'
  | 'readiness'
  | 'copilot'
  | 'documents';

interface ProjectWorkspaceProps {
  project: FullProject;
  initialTab?: WorkspaceTab;
  onBack: () => void;
  onProjectChange: (project: FullProject) => void;
}

const ALL_STATUSES: ProjectStatus[] = [
  'Draft',
  'Analyzed',
  'Awaiting Clarification',
  'Needs Clarification',
  'In Review',
  'Awaiting Approval',
  'Approved',
  'Ready to Start',
  'Archived',
];

export const ProjectWorkspace: React.FC<ProjectWorkspaceProps> = ({
  project,
  initialTab = 'source',
  onBack,
  onProjectChange,
}) => {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(project.notes || '');
  const [error, setError] = useState<string | null>(null);

  const handleUpdateState = async (
    nextState: ProjectState,
    activityMessage?: string,
    saveVersionLabel?: string
  ) => {
    setError(null);
    try {
      const res = await api.updateProject(project.id, {
        state: nextState,
        activityMessage,
        saveVersionLabel,
      });
      onProjectChange(res.project);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save changes.');
    }
  };

  const handleReanalyze = async () => {
    setReanalyzing(true);
    setError(null);
    try {
      const res = await api.analyzeProject(project.id, {
        preferredCategory: project.category !== 'Other' ? project.category : undefined,
        bypassCache: true,
      });
      onProjectChange(res.project);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'AI analysis failed.');
      try {
        const refreshed = await api.getProject(project.id);
        onProjectChange(refreshed.project);
      } catch {
        // ignore refresh error
      }
    } finally {
      setReanalyzing(false);
    }
  };

  const tabs: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'source', label: 'Source & Requirements' },
    { id: 'brief', label: 'Editable Brief' },
    {
      id: 'clarifications',
      label: `Clarifications (${project.state.questions.filter((q) => !q.answered).length})`,
    },
    {
      id: 'scopeguard',
      label: `ScopeGuard (${project.state.scopeRisks.filter((r) => !r.resolved).length})`,
    },
    { id: 'risk-radar', label: `Risk Radar & DNA (${project.riskRadar.overallRiskScore})` },
    { id: 'change-impact', label: 'Change Impact' },
    { id: 'quality-lab', label: 'Quality Lab' },
    {
      id: 'readiness',
      label: `Readiness (${project.readiness.score?.score ?? 0}/100)`,
    },
    { id: 'copilot', label: 'Ask AI Copilot' },
    { id: 'documents', label: 'Timeline · Proposal · Handoff' },
  ];

  const numericScore = project.readiness.score?.score ?? 0;
  const band = project.readiness.score?.band ?? 'Incomplete';

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Workspace Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-subtle shrink-0 mt-0.5"
              title="Back to My Projects"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0 flex-1">
              <input
                type="text"
                defaultValue={project.title}
                onBlur={async (e) => {
                  const val = e.target.value.trim();
                  if (val && val !== project.title) {
                    const res = await api.updateProject(project.id, {
                      title: val,
                      activityMessage: `Renamed project to "${val}"`,
                    });
                    onProjectChange(res.project);
                  }
                }}
                className="font-display text-xl font-bold text-slate-900 bg-transparent border-b border-transparent focus:border-blue-500 focus:outline-none w-full"
              />
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 mt-1">
                <span className="font-mono">v{project.current_version}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-semibold font-mono tabular-nums ${
                    project.readiness.status === 'READY'
                      ? 'text-emerald-700'
                      : project.readiness.status === 'NEEDS CLARIFICATION'
                        ? 'text-amber-700'
                        : 'text-red-700'
                  }`}
                >
                  Readiness: {numericScore}/100 ({band})
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">Scope Risk: {project.scopeRiskMeter}/100</span>
                <span aria-hidden="true">·</span>
                <span>Updated {new Date(project.updated_at).toLocaleString()}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Project Category"
              value={project.category}
              onChange={async (e) => {
                const res = await api.updateProject(project.id, {
                  category: e.target.value as ProjectCategory,
                  activityMessage: `Updated project category to ${e.target.value}`,
                });
                onProjectChange(res.project);
              }}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
            >
              {PROJECT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Project Status"
              value={project.status}
              onChange={async (e) => {
                const res = await api.updateProject(project.id, {
                  status: e.target.value as ProjectStatus,
                  activityMessage: `Changed status to ${e.target.value}`,
                });
                onProjectChange(res.project);
              }}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
            >
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap ${
                showNotes ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              <StickyNote className="w-3.5 h-3.5" />
              Project Notes
            </button>
          </div>
        </div>

        {showNotes && (
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <textarea
              rows={3}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Private project notes, internal observations, or meeting context..."
              className="w-full p-3 text-xs bg-slate-50 border border-slate-300 rounded-xl"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={async () => {
                  const res = await api.updateProject(project.id, {
                    notes: notesDraft,
                    activityMessage: 'Updated project notes.',
                  });
                  onProjectChange(res.project);
                  setShowNotes(false);
                }}
                className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg"
              >
                Save Notes
              </button>
            </div>
          </div>
        )}

        {/* Workspace Tab Bar */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap shrink-0 ${
                activeTab === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      )}

      {/* Active Tab Content */}
      {activeTab === 'source' && (
        <SourceAndIntelligenceTab
          project={project}
          onProjectChange={onProjectChange}
          onUpdateState={handleUpdateState}
          onReanalyze={handleReanalyze}
          reanalyzing={reanalyzing}
        />
      )}
      {activeTab === 'brief' && (
        <EditableBriefTab
          project={project}
          onProjectChange={onProjectChange}
          onUpdateState={handleUpdateState}
        />
      )}
      {activeTab === 'clarifications' && (
        <ClarificationsTab
          project={project}
          onProjectChange={onProjectChange}
          onUpdateState={handleUpdateState}
        />
      )}
      {activeTab === 'scopeguard' && (
        <ScopeGuardTab
          project={project}
          onProjectChange={onProjectChange}
          onUpdateState={handleUpdateState}
        />
      )}
      {activeTab === 'risk-radar' && <RiskRadarTab project={project} />}
      {activeTab === 'change-impact' && (
        <ChangeImpactTab project={project} onProjectChange={onProjectChange} />
      )}
      {activeTab === 'quality-lab' && (
        <QualityLabTab
          project={project}
          onProjectChange={onProjectChange}
          onUpdateState={handleUpdateState}
        />
      )}
      {activeTab === 'readiness' && (
        <ReadinessAndApprovalTab project={project} onProjectChange={onProjectChange} />
      )}
      {activeTab === 'copilot' && (
        <CopilotTab project={project} onProjectChange={onProjectChange} />
      )}
      {activeTab === 'documents' && (
        <ProjectDocumentsTab project={project} onProjectChange={onProjectChange} />
      )}
    </div>
  );
};

