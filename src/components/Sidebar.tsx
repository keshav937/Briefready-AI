import React from 'react';
import {
  Activity,
  BookTemplate,
  Bot,
  FileCheck2,
  FilePlus2,
  FlaskConical,
  FolderKanban,
  GitBranch,
  History,
  LayoutDashboard,
  LogOut,
  MessageSquareMore,
  Radar,
  Settings,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types/briefready';

export type NavSection =
  | 'dashboard'
  | 'create'
  | 'projects'
  | 'copilot'
  | 'intelligence'
  | 'scopeguard'
  | 'risk-radar'
  | 'what-if'
  | 'handoff'
  | 'clarifications'
  | 'quality-lab'
  | 'history'
  | 'templates'
  | 'settings';

interface SidebarProps {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  user: UserProfile;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  activeProjectTitle?: string | null;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'create', label: 'Create New Brief', icon: FilePlus2 },
  { id: 'projects', label: 'My Projects', icon: FolderKanban },
  { id: 'copilot', label: 'AI Project Copilot', icon: Bot },
  { id: 'intelligence', label: 'Project Intelligence', icon: Activity },
  { id: 'scopeguard', label: 'ScopeGuard', icon: ShieldAlert },
  { id: 'risk-radar', label: 'Risk Radar', icon: Radar },
  { id: 'what-if', label: 'What-If Simulator', icon: GitBranch },
  { id: 'handoff', label: 'Developer Handoff', icon: FileCheck2 },
  { id: 'clarifications', label: 'Clarifications', icon: MessageSquareMore },
  { id: 'quality-lab', label: 'Quality Lab', icon: FlaskConical },
  { id: 'history', label: 'History', icon: History },
  { id: 'templates', label: 'Templates', icon: BookTemplate },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onSelectNav,
  user,
  onLogout,
  mobileOpen,
  onCloseMobile,
  activeProjectTitle,
}) => {
  const navContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectNav('dashboard');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-display font-bold text-xs">
            BR
          </div>
          <span className="font-display font-bold text-base text-slate-900 tracking-tight whitespace-nowrap">
            BriefReady
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {activeProjectTitle && (
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
          <p className="text-xs text-slate-500">Active workspace</p>
          <p className="text-sm font-medium text-slate-900 truncate mt-0.5">{activeProjectTitle}</p>
        </div>
      )}

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectNav(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-subtle whitespace-nowrap ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 shrink-0">
        <div className="mb-3">
          <p className="text-sm font-medium text-slate-900 truncate">{user.name}</p>
          <p className="text-xs text-slate-500 truncate">{user.role}{user.company ? ` · ${user.company}` : ''}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-subtle whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{navContent}</div>
        </div>
      )}
    </>
  );
};
