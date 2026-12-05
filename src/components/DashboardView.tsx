import React from 'react';
import { ArrowRight, FilePlus2, FolderOpen, HelpCircle, ShieldAlert } from 'lucide-react';
import type { DashboardActivityEntry, ProjectSummary, UserProfile } from '../types/briefready';

interface DashboardViewProps {
  user: UserProfile;
  projects: ProjectSummary[];
  recentActivity: DashboardActivityEntry[];
  loading: boolean;
  onCreateNew: () => void;
  onOpenProject: (id: string) => void;
  onViewAllProjects: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  projects,
  recentActivity,
  loading,
  onCreateNew,
  onOpenProject,
  onViewAllProjects,
}) => {
  const activeProjects = projects.filter((p) => !p.is_archived);
  const draftCount = activeProjects.filter((p) => p.status === 'Draft').length;
  const awaitingCount = activeProjects.filter((p) => p.status === 'Awaiting Clarification').length;
  const approvedCount = activeProjects.filter((p) => p.status === 'Approved').length;
  const needingAttention = activeProjects.filter(
    (p) =>
      p.readiness?.status === 'NOT READY' ||
      (p.metrics?.unansweredCriticalQuestions ?? 0) > 0 ||
      (p.metrics?.contradictionsCount ?? 0) > 0
  );
  const totalUnresolvedCritical = activeProjects.reduce(
    (sum, p) => sum + (p.metrics?.unansweredCriticalQuestions ?? 0),
    0
  );
  const recentProjects = activeProjects.slice(0, 5);

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Welcome back, {user.name.split(' ')[0]}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Turn incoming client messages into verified, source-traceable project briefs.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 transition-subtle whitespace-nowrap shrink-0"
        >
          <FilePlus2 className="w-4 h-4" />
          Create New Brief
        </button>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Projects</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {activeProjects.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Draft Briefs</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {draftCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Awaiting Clarification</p>
          <p className="text-2xl font-bold text-amber-600 font-mono tabular-nums mt-2">
            {awaitingCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Approved Briefs</p>
          <p className="text-2xl font-bold text-emerald-600 font-mono tabular-nums mt-2">
            {approvedCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Unresolved Critical Questions</p>
          <p className="text-2xl font-bold text-red-600 font-mono tabular-nums mt-2">
            {totalUnresolvedCritical}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Loading workspace projects...
        </div>
      ) : activeProjects.length === 0 ? (
        /* Onboarding & Empty State for New Users */
        <div className="bg-white border border-slate-200 rounded-2xl p-8">
          <h2 className="font-display text-xl font-semibold text-slate-900 mb-2">
            How to create your first source-verified project brief
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl mb-6">
            BriefReady protects you from vague requests and hidden assumptions. Every confirmed requirement stays linked to the client&apos;s exact words.
          </p>

          <div className="grid md:grid-cols-3 gap-6 mb-8">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs font-mono font-semibold text-blue-600 mb-1">01. Paste Request</p>
              <p className="text-sm font-semibold text-slate-900">Capture exact client wording</p>
              <p className="text-xs text-slate-600 mt-1">
                Paste emails, chat messages, or dictated notes—even when incomplete.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs font-mono font-semibold text-blue-600 mb-1">02. Review Clarity</p>
              <p className="text-sm font-semibold text-slate-900">Separate facts from gaps</p>
              <p className="text-xs text-slate-600 mt-1">
                Inspect Confirmed, Unclear, and Missing items plus ScopeGuard risks.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs font-mono font-semibold text-blue-600 mb-1">03. Approve & Export</p>
              <p className="text-sm font-semibold text-slate-900">Lock scope before building</p>
              <p className="text-xs text-slate-600 mt-1">
                Record client clarifications, verify readiness, and export PDF or DOCX.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-xl hover:bg-slate-800 transition-subtle"
          >
            Start Your First Brief
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Recently Analyzed / Updated Projects */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">Recent Projects</h2>
              <button
                type="button"
                onClick={onViewAllProjects}
                className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
              >
                View all projects
              </button>
            </div>
            <div className="divide-y divide-slate-200">
              {recentProjects.map((project) => (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => onOpenProject(project.id)}
                  className="w-full px-6 py-4 text-left hover:bg-slate-50 transition-subtle flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{project.title}</p>
                    <p className="text-xs text-slate-500 mt-1 truncate">
                      {project.category}
                      <span aria-hidden="true"> · </span>
                      {project.status}
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">
                        {project.metrics?.confirmedCount ?? 0} confirmed / {project.metrics?.missingCount ?? 0} missing
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-xs font-medium ${
                        project.readiness?.status === 'READY'
                          ? 'text-emerald-700'
                          : project.readiness?.status === 'NEEDS CLARIFICATION'
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                    >
                      {project.readiness?.status ?? 'NOT READY'}
                    </span>
                    <FolderOpen className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Projects Needing Attention */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">Projects Needing Attention</h2>
            </div>
            {needingAttention.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">
                No urgent blockers across your active projects.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {needingAttention.slice(0, 5).map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="w-full px-6 py-4 text-left hover:bg-slate-50 transition-subtle"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">{project.title}</p>
                      <span className="text-xs font-mono text-red-700 shrink-0">
                        v{project.current_version}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 mt-1.5">
                      {(project.metrics?.unansweredCriticalQuestions ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <HelpCircle className="w-3.5 h-3.5" />
                          {project.metrics?.unansweredCriticalQuestions} critical question(s)
                        </span>
                      )}
                      {(project.metrics?.openRisksCount ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1 text-red-700">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          {project.metrics?.openRisksCount} open risk(s)
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Recent Workspace Activity Feed */}
      {recentActivity.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">Recent Activity</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {recentActivity.slice(0, 8).map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() => onOpenProject(act.project_id)}
                className="w-full px-6 py-3 text-left hover:bg-slate-50 transition-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900">{act.project_title}</span>
                  <span aria-hidden="true" className="text-slate-400"> · </span>
                  <span className="font-medium text-blue-700">{act.action}</span>
                  <p className="text-slate-600 truncate mt-0.5">{act.detail}</p>
                </div>
                <span className="font-mono text-slate-400 shrink-0">
                  {new Date(act.created_at).toLocaleString()}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
