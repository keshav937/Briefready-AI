import React, { useMemo, useState } from 'react';
import { Archive, Copy, FolderOpen, Plus, Search, Trash2 } from 'lucide-react';
import { PROJECT_CATEGORIES, type ProjectSummary } from '../types/briefready';

interface ProjectsListViewProps {
  projects: ProjectSummary[];
  loading: boolean;
  onCreateNew: () => void;
  onOpenProject: (id: string) => void;
  onDuplicateProject: (id: string) => Promise<void>;
  onToggleArchive: (project: ProjectSummary) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
}

export const ProjectsListView: React.FC<ProjectsListViewProps> = ({
  projects,
  loading,
  onCreateNew,
  onOpenProject,
  onDuplicateProject,
  onToggleArchive,
  onDeleteProject,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'version'>('updated');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return projects
      .filter((p) => (showArchived ? p.is_archived === 1 : p.is_archived === 0))
      .filter((p) => (statusFilter === 'ALL' ? true : p.status === statusFilter))
      .filter((p) => (categoryFilter === 'ALL' ? true : p.category === categoryFilter))
      .filter((p) => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          p.title.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.original_request.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'version') return b.current_version - a.current_version;
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      });
  }, [projects, showArchived, statusFilter, categoryFilter, search, sortBy]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">My Projects</h1>
          <p className="text-sm text-slate-600 mt-1">
            Search, filter, duplicate, or archive your analyzed client briefs.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 transition-subtle whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Brief
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, category, or original request text..."
            className="w-full pl-10 pr-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl"
          >
            <option value="ALL">All Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Analyzed">Analyzed</option>
            <option value="Awaiting Clarification">Awaiting Clarification</option>
            <option value="Needs Clarification">Needs Clarification</option>
            <option value="In Review">In Review</option>
            <option value="Awaiting Approval">Awaiting Approval</option>
            <option value="Approved">Approved</option>
            <option value="Ready to Start">Ready to Start</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl"
          >
            <option value="ALL">All Categories</option>
            {PROJECT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'updated' | 'title' | 'version')}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl"
          >
            <option value="updated">Sort: Recently Updated</option>
            <option value="title">Sort: Title (A-Z)</option>
            <option value="version">Sort: Version</option>
          </select>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setShowArchived(false)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
                !showArchived ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setShowArchived(true)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-subtle whitespace-nowrap ${
                showArchived ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Archived
            </button>
          </div>
        </div>
      </div>

      {/* Table / List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading projects...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-800">
              {showArchived ? 'No archived projects found.' : 'No matching projects found.'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Adjust your filters or create a new project brief to get started.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filtered.map((project) => (
              <div
                key={project.id}
                className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70 transition-subtle"
              >
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="text-left group"
                  >
                    <h3 className="text-base font-semibold text-slate-900 group-hover:text-blue-600 transition-subtle truncate">
                      {project.title}
                    </h3>
                  </button>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 mt-1">
                    <span>{project.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{project.status}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">v{project.current_version}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-medium font-mono tabular-nums ${
                        (project.readiness?.score?.score ?? 0) >= 86
                          ? 'text-emerald-700'
                          : (project.readiness?.score?.score ?? 0) >= 51
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                    >
                      Score {project.readiness?.score?.score ?? 0}/100 ({project.readiness?.status ?? 'NOT READY'})
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {project.metrics?.analysisStatus !== 'completed' &&
                      (project.metrics?.confirmedCount ?? 0) === 0
                        ? project.metrics?.analysisStatus === 'failed' || project.metrics?.analysisStatus === 'unavailable'
                          ? 'Analysis failed — retry in workspace'
                          : 'Analysis pending'
                        : `${project.metrics?.confirmedCount ?? 0} confirmed, ${project.metrics?.unclearCount ?? 0} unclear, ${project.metrics?.missingCount ?? 0} missing`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-2 line-clamp-1">{project.original_request}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-subtle whitespace-nowrap"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Open
                  </button>
                  <button
                    type="button"
                    disabled={busyId === project.id}
                    onClick={async () => {
                      setBusyId(project.id);
                      try {
                        await onDuplicateProject(project.id);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    title="Duplicate project"
                    className="p-2 text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-subtle"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busyId === project.id}
                    onClick={async () => {
                      setBusyId(project.id);
                      try {
                        await onToggleArchive(project);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    title={project.is_archived ? 'Restore from archive' : 'Archive project'}
                    className="p-2 text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-subtle"
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>

                  {confirmDeleteId === project.id ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busyId === project.id}
                        onClick={async () => {
                          setBusyId(project.id);
                          try {
                            await onDeleteProject(project.id);
                          } finally {
                            setBusyId(null);
                            setConfirmDeleteId(null);
                          }
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium bg-red-600 text-white rounded-lg hover:bg-red-700"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(project.id)}
                      title="Delete project"
                      className="p-2 text-red-600 hover:text-red-700 bg-white border border-slate-200 rounded-lg hover:bg-red-50 transition-subtle"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
