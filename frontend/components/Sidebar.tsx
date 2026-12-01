import { Folder, Layers, LayoutDashboard, ListTodo, PanelLeftClose, PanelLeftOpen, Plus, Settings, X } from 'lucide-react';
import { Project, User, ViewType } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import Avatar from './Avatar';

interface SidebarProps {
  currentUser: User;
  projects: Project[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onNewProject: () => void;
  activeView: ViewType;
  onSelectView: (view: ViewType) => void;
  compact?: boolean;
  onToggleCompact?: () => void;
  onClose?: () => void;
  className?: string;
}

export default function Sidebar({
  currentUser, projects, activeProjectId, onSelectProject, onNewProject, activeView, onSelectView,
  compact = false, onToggleCompact, onClose, className = '',
}: SidebarProps) {
  const { t } = useLanguage();
  const projectSelected = [ViewType.BOARD, ViewType.LIST, ViewType.GANTT].includes(activeView);
  const ToggleIcon = compact ? PanelLeftOpen : PanelLeftClose;
  const toggleLabel = t(compact ? 'nav.expand_sidebar' : 'nav.collapse_sidebar');

  return (
    <aside aria-label={t('nav.workspace')} data-compact={compact}
      className={`ui-sidebar flex shrink-0 flex-col ${onToggleCompact ? 'ui-sidebar--resizable' : ''} ${className}`}>
      <div className="ui-sidebar-header ui-divider flex shrink-0 items-center gap-2 border-b">
        {onToggleCompact && (
          <button type="button" aria-label={toggleLabel} title={toggleLabel} aria-expanded={!compact}
            aria-controls="desktop-workspace-navigation" onClick={onToggleCompact}
            className={`ui-button ui-icon-button ${compact ? 'ui-button--quiet' : 'ui-button--close'}`}>
            <ToggleIcon aria-hidden="true" className="h-4 w-4" />
          </button>
        )}
        <div aria-hidden={compact} className="ui-sidebar-label flex min-w-0 flex-1 items-center gap-2">
          <span className="ui-brand-icon"><Layers aria-hidden="true" className="h-4 w-4" /></span>
          <span className="ui-heading whitespace-nowrap">TaskFlow</span>
        </div>
        {onClose && (
          <button type="button" aria-label={t('nav.close')} onClick={onClose}
            className="ui-button ui-button--close ui-icon-button">
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        )}
      </div>

      <div id={onToggleCompact ? 'desktop-workspace-navigation' : undefined}
        className="ui-sidebar-items min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-4">
        <nav aria-label={t('nav.overview')} className="ui-sidebar-overview space-y-0.5">
          <h2 aria-hidden={compact} className="ui-sidebar-label ui-sidebar-group-title px-2.5">{t('nav.overview')}</h2>
          <button type="button" onClick={() => onSelectView(ViewType.DASHBOARD)}
            title={compact ? t('nav.dashboard') : undefined} aria-pressed={activeView === ViewType.DASHBOARD}
            className="ui-button ui-button--quiet ui-nav-item">
            <span className="ui-sidebar-slot"><LayoutDashboard aria-hidden="true" className="h-4 w-4" /></span>
            <span className="ui-sidebar-label truncate">{t('nav.dashboard')}</span>
          </button>
          <button type="button" onClick={() => onSelectView(ViewType.MY_TASKS)}
            title={compact ? t('nav.my_tasks') : undefined} aria-pressed={activeView === ViewType.MY_TASKS}
            className="ui-button ui-button--quiet ui-nav-item">
            <span className="ui-sidebar-slot"><ListTodo aria-hidden="true" className="h-4 w-4" /></span>
            <span className="ui-sidebar-label truncate">{t('nav.my_tasks')}</span>
          </button>
        </nav>
        <nav aria-label={t('nav.projects')} className="ui-sidebar-projects ui-divider space-y-0.5">
          <div className="ui-sidebar-project-header">
            <h2 aria-hidden={compact} className="ui-sidebar-label ui-sidebar-group-title">{t('nav.projects')}</h2>
            <button type="button" aria-label={t('action.new_project')} title={t('action.new_project')} onClick={onNewProject}
              className="ui-button ui-button--quiet ui-button--small ui-icon-button">
              <Plus aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
          {projects.map(project => {
            const active = projectSelected && activeProjectId === project.id;
            return (
              <button key={project.id} type="button" onClick={() => onSelectProject(project.id)}
                title={project.name} aria-pressed={active} className="ui-button ui-button--quiet ui-nav-item">
                <span className="ui-sidebar-slot ui-sidebar-project-icon" aria-hidden="true" data-tone={active ? 'blue' : 'slate'}>
                  {Array.from(project.name.trim())[0] ?? <Folder className="h-3.5 w-3.5" />}
                </span>
                <span className="ui-sidebar-label truncate">{project.name}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="shrink-0 p-2.5">
        <button type="button" onClick={() => onSelectView(ViewType.SETTINGS)}
          title={t('settings.title')} aria-label={compact ? t('settings.title') : undefined} aria-pressed={activeView === ViewType.SETTINGS}
          className="ui-button ui-button--quiet ui-nav-item">
          <span className="ui-sidebar-slot"><Avatar user={currentUser} profile /></span>
          <span className="ui-sidebar-label min-w-0 flex-1 text-start">
            <span className="block truncate">{currentUser.name}</span>
            <span className="ui-meta block truncate">{currentUser.email}</span>
          </span>
          <Settings aria-hidden="true" className="ui-sidebar-label h-4 w-4 shrink-0" />
        </button>
      </div>
    </aside>
  );
}
