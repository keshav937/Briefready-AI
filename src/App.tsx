import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Menu } from 'lucide-react';
import { api, setInMemoryToken, type DashboardIntelligenceSummary } from './api/client';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import {
  GlobalClarificationsView,
  GlobalCopilotView,
  GlobalHandoffView,
  GlobalHistoryView,
  GlobalIntelligenceView,
  GlobalQualityLabView,
  GlobalRiskRadarView,
  GlobalScopeGuardView,
  GlobalWhatIfView,
  SettingsView,
  TemplatesView,
} from './components/GlobalModuleViews';
import { ProjectsListView } from './components/ProjectsListView';
import { ProjectWorkspace, type WorkspaceTab } from './components/ProjectWorkspace';
import { RequestInputView } from './components/RequestInputView';
import { Sidebar, type NavSection } from './components/Sidebar';
import type {
  AiStatusSummary,
  DashboardActivityEntry,
  FullProject,
  ProjectCategory,
  ProjectSummary,
  ProjectTemplate,
  UserProfile,
} from './types/briefready';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [aiConfigured, setAiConfigured] = useState(true);
  const [aiStatus, setAiStatus] = useState<AiStatusSummary | null>(null);
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [recentActivity, setRecentActivity] = useState<DashboardActivityEntry[]>([]);
  const [intelligenceSummary, setIntelligenceSummary] = useState<DashboardIntelligenceSummary | null>(null);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [templates, setTemplates] = useState<ProjectTemplate[]>([]);
  const [activeProject, setActiveProject] = useState<FullProject | null>(null);
  const [workspaceInitialTab, setWorkspaceInitialTab] = useState<WorkspaceTab>('source');
  const [prefillRequest, setPrefillRequest] = useState<{ text: string; category: ProjectCategory } | null>(null);

  const refreshWorkspaceData = useCallback(async () => {
    setProjectsLoading(true);
    try {
      const [projRes, tplRes] = await Promise.all([api.listProjects(), api.listTemplates()]);
      setProjects(projRes.projects);
      setRecentActivity(projRes.recentActivity ?? []);
      setIntelligenceSummary(projRes.intelligenceSummary ?? null);
      setTemplates(tplRes.templates);
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    api
      .health()
      .then((h) => {
        setAiConfigured(h.aiConfigured);
        if (h.aiStatus) setAiStatus(h.aiStatus);
      })
      .catch(() => {});

    api
      .me()
      .then((res) => {
        setUser(res.user);
        refreshWorkspaceData();
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
  }, [refreshWorkspaceData]);

  const handleAuthenticated = async (loggedInUser: UserProfile) => {
    setUser(loggedInUser);
    await refreshWorkspaceData();
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setInMemoryToken(null);
    setUser(null);
    setActiveProject(null);
    setProjects([]);
    setRecentActivity([]);
    setIntelligenceSummary(null);
  };

  const openProject = async (projectId: string, tab: WorkspaceTab = 'source') => {
    const res = await api.getProject(projectId);
    setWorkspaceInitialTab(tab);
    setActiveProject(res.project);
    setActiveNav('projects');
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-slate-500">
        Loading BriefReady...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      <Sidebar
        activeNav={activeNav}
        onSelectNav={(nav) => {
          setActiveNav(nav);
          if (nav !== 'projects') {
            setActiveProject(null);
          }
          if (nav === 'create') {
            setPrefillRequest(null);
          }
        }}
        user={user}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        activeProjectTitle={activeProject?.title ?? null}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header className="lg:hidden h-14 px-4 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display font-bold text-base text-slate-900">BriefReady</span>
          <div className="w-8" />
        </header>

        {/* AI Configuration Notice if GEMINI_API_KEY is missing */}
        {!aiConfigured && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              AI analysis requires <code className="font-mono font-semibold">GEMINI_API_KEY</code> to be configured in Settings &gt; Secrets. Saved projects, deterministic Readiness Scoring, and PDF/DOCX exports remain fully available.
            </span>
          </div>
        )}

        {aiConfigured && aiStatus?.lastError && (aiStatus.lastError.code === 'AI_QUOTA_EXHAUSTED' || aiStatus.lastError.code === 'AI_MODEL_OVERLOADED') && (
          <div className="bg-slate-900 text-slate-100 border-b border-slate-800 px-6 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
            <span>
              Notice ({aiStatus.lastError.code}): {aiStatus.lastError.message}
            </span>
            <button
              type="button"
              onClick={() => setActiveNav('settings')}
              className="text-blue-300 hover:underline font-medium shrink-0"
            >
              Inspect AI Provider Status
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-8 overflow-y-auto">
          {activeNav === 'projects' && activeProject ? (
            <ProjectWorkspace
              key={`${activeProject.id}-${workspaceInitialTab}`}
              project={activeProject}
              initialTab={workspaceInitialTab}
              onBack={() => {
                setActiveProject(null);
                refreshWorkspaceData();
              }}
              onProjectChange={(updated) => {
                setActiveProject(updated);
                setProjects((prev) =>
                  prev.map((p) =>
                    p.id === updated.id
                      ? {
                          ...p,
                          title: updated.title,
                          category: updated.category,
                          status: updated.status,
                          current_version: updated.current_version,
                          updated_at: updated.updated_at,
                          readiness: updated.readiness,
                          riskRadar: updated.riskRadar,
                          scopeRiskMeter: updated.scopeRiskMeter,
                          briefDna: updated.briefDna,
                        }
                      : p
                  )
                );
              }}
            />
          ) : activeNav === 'dashboard' ? (
            <DashboardView
              user={user}
              projects={projects}
              recentActivity={recentActivity}
              intelligenceSummary={intelligenceSummary}
              loading={projectsLoading}
              onCreateNew={() => {
                setPrefillRequest(null);
                setActiveNav('create');
              }}
              onOpenProject={(id) => openProject(id, 'source')}
              onViewAllProjects={() => setActiveNav('projects')}
            />
          ) : activeNav === 'create' ? (
            <RequestInputView
              key={prefillRequest ? prefillRequest.text.slice(0, 20) : 'blank'}
              initialRequest={prefillRequest?.text ?? ''}
              initialCategory={prefillRequest?.category ?? 'Other'}
              onProjectCreatedAndAnalyzed={(proj) => {
                setActiveProject(proj);
                setWorkspaceInitialTab('source');
                setActiveNav('projects');
                refreshWorkspaceData();
              }}
              onDraftSaved={(proj) => {
                setActiveProject(proj);
                setWorkspaceInitialTab('source');
                setActiveNav('projects');
                refreshWorkspaceData();
              }}
            />
          ) : activeNav === 'projects' ? (
            <ProjectsListView
              projects={projects}
              loading={projectsLoading}
              onCreateNew={() => {
                setPrefillRequest(null);
                setActiveNav('create');
              }}
              onOpenProject={(id) => openProject(id, 'source')}
              onDuplicateProject={async (id) => {
                await api.duplicateProject(id);
                await refreshWorkspaceData();
              }}
              onToggleArchive={async (proj) => {
                await api.updateProject(proj.id, {
                  is_archived: proj.is_archived ? 0 : 1,
                });
                await refreshWorkspaceData();
              }}
              onDeleteProject={async (id) => {
                await api.deleteProject(id);
                await refreshWorkspaceData();
              }}
            />
          ) : activeNav === 'copilot' ? (
            <GlobalCopilotView projects={projects} onOpenProjectTab={openProject} />
          ) : activeNav === 'intelligence' ? (
            <GlobalIntelligenceView projects={projects} onOpenProjectTab={openProject} />
          ) : activeNav === 'risk-radar' ? (
            <GlobalRiskRadarView projects={projects} onOpenProjectTab={openProject} />
          ) : activeNav === 'what-if' ? (
            <GlobalWhatIfView projects={projects} onOpenProjectTab={openProject} />
          ) : activeNav === 'handoff' ? (
            <GlobalHandoffView projects={projects} onOpenProjectTab={openProject} />
          ) : activeNav === 'clarifications' ? (
            <GlobalClarificationsView projects={projects} onOpenProjectTab={openProject} />
          ) : activeNav === 'scopeguard' ? (
            <GlobalScopeGuardView projects={projects} onOpenProjectTab={openProject} />
          ) : activeNav === 'quality-lab' ? (
            <GlobalQualityLabView projects={projects} onOpenProjectTab={openProject} />
          ) : activeNav === 'history' ? (
            <GlobalHistoryView projects={projects} onOpenProjectTab={openProject} />
          ) : activeNav === 'templates' ? (
            <TemplatesView
              templates={templates}
              onRefresh={refreshWorkspaceData}
              onUseTemplate={(tpl) => {
                setPrefillRequest({ text: tpl.sample_request, category: tpl.category });
                setActiveNav('create');
              }}
            />
          ) : (
            <SettingsView
              user={user}
              onUserChange={setUser}
              onAccountDeleted={() => {
                setInMemoryToken(null);
                setUser(null);
                setActiveProject(null);
                setProjects([]);
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
}

