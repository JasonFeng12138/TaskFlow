import React, { useState, useEffect, useRef, useCallback } from 'react';
import Sidebar from './components/Sidebar';
import TaskCard from './components/TaskCard';
import Dashboard from './components/Dashboard';
import { MyTasks, ProjectTaskList } from './components/TaskLists';
import GanttView from './components/GanttView';
import SettingsView from './components/SettingsView';
import NewTaskModal from './components/NewTaskModal';
import TaskDetailModal from './components/TaskDetailModal';
import AuthView from './components/AuthView';
import ProjectDialog from './components/ProjectDialog';
import ConfirmDialog from './components/ConfirmDialog';
import NotificationsDialog from './components/NotificationsDialog';
import { useViewportGestures } from './contexts/useViewportGestures';
import { useCalendarDay } from './contexts/useCalendarDay';
import { usePreferences } from './contexts/PreferencesContext';
import { Task, Status, ViewType, User, Workspace } from './types';
import { api, ApiError, apiErrorMessage, TaskChanges } from './services/api';
import { clearTaskLink, readTaskLink } from './services/taskLinks';
import seedTags from './data/tags.json';
import { DragDropContext, Droppable, Draggable, DraggableLocation, DropResult, DroppableProps } from '@hello-pangea/dnd';
import { 
  Plus, 
  Layout,
  List,
  GanttChartSquare,
  Menu,
  Briefcase,
  ListTodo,
  Loader2,
  Settings,
  LogOut,
  Users,
  Bell,
} from 'lucide-react';
import { useLanguage } from './contexts/LanguageContext';
import { statusTone } from './contexts/presentation';

function canMoveToColumn(source: string, destination: string) {
  return destination !== Status.TODO || source === Status.TODO;
}

function tagOptionsFor(tasks: Task[]) {
  const tags = new Map(seedTags.map(tag => [tag.name, tag]));
  for (const task of tasks) {
    for (const name of task.tags) {
      if (!tags.has(name)) tags.set(name, { id: name, name });
    }
  }
  return [...tags.values()];
}

/**
 * StrictDroppable Component
 * 
 * Mitigation for React 18's double-rendering/concurrency and @hello-pangea/dnd.
 */
export const StrictDroppable = ({ children, ...props }: DroppableProps) => {
  const [enabled, setEnabled] = useState(false);
  
  useEffect(() => {
    const animation = requestAnimationFrame(() => setEnabled(true));
    return () => {
      cancelAnimationFrame(animation);
      setEnabled(false);
    };
  }, []);

  if (!enabled) {
    return null;
  }
  
  return <Droppable {...props}>{children}</Droppable>;
};

const BoardView: React.FC<{
  columns: Record<Status, Task[]>;
  onDragEnd: (result: DropResult) => void;
  onDragStart: () => void;
  onTaskClick: (task: Task) => void;
  onArchiveTask: (task: Task) => void;
  onAddTask: () => void;
  users: Record<string, User>;
  busy: boolean;
}> = ({ columns, onDragEnd, onDragStart, onTaskClick, onArchiveTask, onAddTask, users, busy }) => {
  const { t } = useLanguage();
  const today = useCalendarDay();
  const positionLabel = ({ droppableId, index }: DraggableLocation) => ({
    column: t('column.' + droppableId.toLowerCase()),
    position: index + 1,
  });

  return (
    <main className="ui-page min-h-0 flex-1 overflow-x-auto">
      <DragDropContext
        dragHandleUsageInstructions={t('drag.instructions')}
        onBeforeDragStart={onDragStart}
        onDragStart={(_result, { announce }) => announce(t('drag.start'))}
        onDragUpdate={({ destination }, { announce }) => {
          announce(destination ? t('drag.move', positionLabel(destination)) : t('drag.outside'));
        }}
        onDragEnd={(result, { announce }) => {
          const { source, destination } = result;
          if (!destination) announce(t('drag.cancel'));
          else if (!canMoveToColumn(source.droppableId, destination.droppableId)) announce(t('drag.blocked'));
          else announce(t('drag.drop', positionLabel(destination)));
          onDragEnd(result);
        }}
      >
        <div className="ui-board-layout flex h-full">
          {[
            { id: Status.TODO, title: t('column.todo') },
            { id: Status.IN_PROGRESS, title: t('column.in_progress') },
            { id: Status.COMPLETED, title: t('column.completed') }
          ].map((col) => (
            <section key={col.id} className="ui-board-column flex flex-col" data-tone={statusTone[col.id]}>
              <div className="mb-2 flex min-h-7 shrink-0 items-center gap-2 px-1">
                <span className="ui-status-dot" aria-hidden="true" />
                <h3 className="ui-section-title">{col.title}</h3>
                <span className="ui-badge ml-auto tabular-nums" data-tone={statusTone[col.id]}>{columns[col.id].length}</span>
              </div>

              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                {col.id === Status.TODO && columns[col.id].length === 0 && (
                  <button type="button" onClick={onAddTask} className="ui-button ui-button--dashed mb-2 w-full shrink-0">
                    <Plus aria-hidden="true" className="h-3.5 w-3.5" />{t('action.push_task')}
                  </button>
                )}

                <StrictDroppable droppableId={col.id}>
                  {(provided, snapshot) => (
                    <div 
                      ref={provided.innerRef} 
                      {...provided.droppableProps} 
                      className={`min-h-28 flex-1 rounded-[var(--ui-panel-radius)] ${snapshot.isDraggingOver ? 'bg-[var(--ui-selected)]' : ''}`}
                    >
                      {columns[col.id].length === 0 && !snapshot.isDraggingOver && (
                        <p className="ui-meta px-2 py-3">{t('column.empty')}</p>
                      )}
                      {columns[col.id].map((task, index) => (
                        <Draggable key={task.id} draggableId={task.id} index={index} isDragDisabled={busy}>
                          {(provided, snapshot) => (
                            <TaskCard task={task} users={users} busy={busy} today={today}
                              draggable={provided} isDragging={snapshot.isDragging}
                              onClick={onTaskClick} onArchive={onArchiveTask} />
                          )}
                        </Draggable>
                      ))}
                      {provided.placeholder}
                    </div>
                  )}
                </StrictDroppable>
              </div>
            </section>
          ))}
        </div>
      </DragDropContext>
    </main>
  );
};

const App: React.FC = () => {
  useViewportGestures();
  const { t } = useLanguage();
  const { homeView, sidebarMode, setSidebarMode } = usePreferences();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncFailed, setSyncFailed] = useState(false);
  const [mutationError, setMutationError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState('');
  const [selectedView, setActiveView] = useState<ViewType | null>(null);
  const activeView = selectedView ?? (homeView === 'my-tasks' ? ViewType.MY_TASKS : ViewType.DASHBOARD);
  const [projectDialog, setProjectDialog] = useState<'new' | 'members' | null>(null);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [incomingTaskLink, setIncomingTaskLink] = useState(readTaskLink);
  const [unavailableTaskLink, setUnavailableTaskLink] = useState(false);
  const [archiveTaskId, setArchiveTaskId] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const sidebarDialog = useRef<HTMLDialogElement>(null);
  const requestId = useRef(0);
  const mutating = useRef(false);
  const dragging = useRef(false);

  const refreshWorkspace = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const snapshot = await api.getWorkspace();
      if (id !== requestId.current) return;
      setWorkspace(snapshot);
      setSyncFailed(false);
    } catch (error) {
      if (id !== requestId.current) return;
      if (error instanceof ApiError && error.status === 401) {
        setWorkspace(null);
        setActiveProjectId('');
        setActiveView(null);
        setProjectDialog(null);
        setIsTaskModalOpen(false);
        setSelectedTaskId(null);
        setIncomingTaskLink(readTaskLink());
        setArchiveTaskId(null);
        setIsSidebarOpen(false);
        setShowNotifications(false);
        setSyncFailed(false);
      } else {
        setSyncFailed(true);
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void refreshWorkspace(); }, [refreshWorkspace]);
  useEffect(() => {
    const drawer = sidebarDialog.current;
    if (!isSidebarOpen || !drawer) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    function closeOnDesktop() {
      if (desktop.matches) setIsSidebarOpen(false);
    }
    if (desktop.matches) {
      closeOnDesktop();
      return;
    }
    drawer.showModal();
    desktop.addEventListener('change', closeOnDesktop);
    return () => {
      desktop.removeEventListener('change', closeOnDesktop);
      drawer.close();
    };
  }, [isSidebarOpen]);

  useEffect(() => {
    if (!workspace || !incomingTaskLink) return;
    const task = workspace.tasks.find(item => item.projectId === incomingTaskLink.projectId && item.id === incomingTaskLink.taskId);
    setIncomingTaskLink(null);
    setUnavailableTaskLink(!task);
    if (task) {
      setActiveProjectId(task.projectId);
      setActiveView(task.isDeleted ? ViewType.LIST : ViewType.BOARD);
      setSelectedTaskId(task.id);
    }
  }, [workspace, incomingTaskLink]);
  const signedIn = workspace !== null;
  useEffect(() => {
    if (!signedIn) return;
    function refreshIfVisible() {
      if (!mutating.current && !dragging.current && document.visibilityState === 'visible') void refreshWorkspace();
    }
    const timer = window.setInterval(refreshIfVisible, 10000);
    window.addEventListener('focus', refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshIfVisible);
    };
  }, [signedIn, refreshWorkspace]);

  async function mutate<T,>(action: () => Promise<T>): Promise<T | undefined> {
    if (mutating.current) return;
    mutating.current = true;
    requestId.current += 1;
    setBusy(true);
    setMutationError(null);
    try {
      const result = await action();
      await refreshWorkspace();
      return result;
    } catch (error) {
      setMutationError(error);
      if (error instanceof ApiError && [401, 404, 409].includes(error.status)) await refreshWorkspace();
    } finally {
      mutating.current = false;
      setBusy(false);
    }
  }

  const projects = workspace?.projects ?? [];
  const allTasks = workspace?.tasks ?? [];
  const activeProject = projects.find(project => project.id === activeProjectId);
  const selectedTask = allTasks.find(task => task.id === selectedTaskId) ?? null;
  const projectTasks = allTasks.filter(task => task.projectId === activeProjectId);
  const activeTasks = projectTasks.filter(task => !task.isDeleted);
  const columns: Record<Status, Task[]> = {
    [Status.TODO]: [],
    [Status.IN_PROGRESS]: [],
    [Status.COMPLETED]: [],
  };
  for (const task of activeTasks) columns[task.status].push(task);
  for (const tasks of Object.values(columns)) tasks.sort((left, right) => left.position - right.position);

  const tagOptions = tagOptionsFor(projectTasks);
  const detailTags = selectedTask && selectedTask.projectId !== activeProjectId
    ? tagOptionsFor(allTasks.filter(task => task.projectId === selectedTask.projectId)) : tagOptions;

  function dismissTaskLink() {
    clearTaskLink();
    setIncomingTaskLink(null);
    setUnavailableTaskLink(false);
  }

  function closeTask() {
    setSelectedTaskId(null);
    dismissTaskLink();
  }

  function selectProject(id: string) {
    dismissTaskLink();
    setActiveProjectId(id);
    setSelectedTaskId(null);
    setArchiveTaskId(null);
    setIsSidebarOpen(false);
    setMutationError(null);
    if ([ViewType.DASHBOARD, ViewType.SETTINGS, ViewType.MY_TASKS].includes(activeView)) setActiveView(ViewType.BOARD);
  }

  function selectView(view: ViewType) {
    dismissTaskLink();
    setActiveView(view);
    setIsSidebarOpen(false);
  }

  function openProjectDialog(kind: 'new' | 'members') {
    setMutationError(null);
    setIsSidebarOpen(false);
    setProjectDialog(kind);
  }

  function openNewTask() {
    setMutationError(null);
    setIsTaskModalOpen(true);
  }

  function selectTask(task: Task) {
    dismissTaskLink();
    setMutationError(null);
    setSelectedTaskId(task.id);
  }

  function requestArchive(task: Task) {
    setMutationError(null);
    setArchiveTaskId(task.id);
  }

  async function saveProject(name: string, description: string) {
    if (projectDialog === 'members' && activeProject) {
      return Boolean(await mutate(() => api.updateProject(activeProject.id, name, description)));
    }
    const project = await mutate(() => api.createProject(name, description));
    if (!project) return false;
    setActiveProjectId(project.id);
    setActiveView(ViewType.BOARD);
    return true;
  }

  async function updateTask(id: string, changes: TaskChanges, version?: number) {
    const task = allTasks.find(item => item.id === id);
    if (!task) return false;
    return Boolean(await mutate(async () => {
      const updated = await api.updateTask(task, changes, version);
      if (!updated) {
        setWorkspace(current => current && { ...current, tasks: current.tasks.filter(item => item.id !== id) });
        if (selectedTaskId === id) closeTask();
      }
      return true;
    }));
  }

  async function confirmArchive(id: string) {
    setArchiveTaskId(null);
    if (await updateTask(id, { isDeleted: true })) {
      setSelectedTaskId(current => current === id ? null : current);
      if (readTaskLink()?.taskId === id) dismissTaskLink();
    }
  }

  function onDragEnd({ source, destination, draggableId }: DropResult) {
    dragging.current = false;
    if (!destination || (source.droppableId === destination.droppableId && source.index === destination.index)) return;
    const status = destination.droppableId as Status;
    if (!canMoveToColumn(source.droppableId, status)) return;
    const remaining = columns[status].filter(task => task.id !== draggableId);
    void updateTask(draggableId, { status, beforeTaskId: remaining[destination.index]?.id ?? null });
  }

  if (loading) {
    return <main className="ui-page ui-muted grid min-h-screen place-items-center">
      <div className="flex items-center gap-2"><Loader2 className="h-4 w-4 motion-safe:animate-spin" />{t('loading')}</div>
    </main>;
  }
  const syncError = syncFailed ? t('error.sync_workspace') : '';
  const error = mutationError == null ? '' : apiErrorMessage(mutationError, t, 'error.save');
  if (!workspace) return <AuthView onSignedIn={refreshWorkspace} connectionError={syncError} />;

  const isDashboard = activeView === ViewType.DASHBOARD;
  const isSettings = activeView === ViewType.SETTINGS;
  const isMyTasks = activeView === ViewType.MY_TASKS;
  const { users } = workspace;
  const projectView = !isDashboard && !isSettings && !isMyTasks && Boolean(activeProject);
  const sidebarProps = {
    currentUser: workspace.currentUser,
    projects,
    activeProjectId,
    onSelectProject: selectProject,
    onNewProject: () => openProjectDialog('new'),
    activeView,
    onSelectView: selectView,
  };

  function renderContent() {
    if (isDashboard) return <Dashboard workspace={workspace} onOpenTask={selectTask}
      onOpenMyTasks={() => selectView(ViewType.MY_TASKS)}
      onOpenProjectList={id => { selectProject(id); setActiveView(ViewType.LIST); }} />;
    if (isSettings) return <SettingsView />;
    if (isMyTasks) return <MyTasks tasks={allTasks} projects={projects} userId={workspace.currentUser.id} users={users} onClickTask={selectTask} />;
    if (!activeProject) return <p className="ui-page ui-muted">{t('project.select')}</p>;
    switch (activeView) {
      case ViewType.BOARD:
        return <BoardView columns={columns} onDragEnd={onDragEnd} onDragStart={() => {
          dragging.current = true;
          requestId.current += 1;
        }} onTaskClick={selectTask} onArchiveTask={requestArchive} onAddTask={openNewTask} users={users} busy={busy} />;
      case ViewType.LIST:
        return <ProjectTaskList key={activeProject.id} tasks={projectTasks} users={users}
          members={workspace.membersByProject[activeProject.id] ?? []} onClickTask={selectTask} />;
      case ViewType.GANTT:
        return <GanttView key={activeProject.id} tasks={activeTasks} users={users} onTaskClick={selectTask} />;
    }
  }

  const visibleError = syncError || (!selectedTask && !projectDialog && !isTaskModalOpen ? error : '');

  return (
    <div className="relative flex h-screen overflow-hidden">
      <dialog id="mobile-workspace-navigation" ref={sidebarDialog} aria-label={t('nav.workspace')}
        className="ui-mobile-sidebar lg:hidden"
        onCancel={event => { event.preventDefault(); setIsSidebarOpen(false); }}
        onClick={event => {
          if (event.target === event.currentTarget) setIsSidebarOpen(false);
        }}>
        <Sidebar {...sidebarProps} onClose={() => setIsSidebarOpen(false)} className="h-full" />
      </dialog>
      <div className="ui-divider hidden h-full shrink-0 border-r lg:block">
        <Sidebar {...sidebarProps} compact={sidebarMode === 'compact'}
          onToggleCompact={() => setSidebarMode(sidebarMode === 'compact' ? 'expanded' : 'compact')} className="h-full" />
      </div>

      <div className="flex h-full min-w-0 flex-1 flex-col">
        <header className="ui-topbar ui-divider flex shrink-0 flex-wrap items-center justify-between gap-2 border-b py-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" aria-label={t('nav.open')} aria-haspopup="dialog" aria-expanded={isSidebarOpen}
              aria-controls="mobile-workspace-navigation" className="ui-button ui-button--quiet ui-icon-button lg:hidden"
              onClick={() => setIsSidebarOpen(true)}>
              <Menu aria-hidden="true" className="h-4 w-4" />
            </button>
            {isDashboard && <Briefcase aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--ui-accent)]" />}
            {isMyTasks && <ListTodo aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--ui-accent)]" />}
            {isSettings && <Settings aria-hidden="true" className="ui-muted h-4 w-4 shrink-0" />}
            <h1 className="ui-title truncate">
              {isDashboard ? t('dashboard.overview') : isSettings ? t('settings.title') : isMyTasks ? t('nav.my_tasks') : activeProject?.name ?? t('nav.projects')}
            </h1>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {projectView && (
              <button type="button" onClick={() => openProjectDialog('members')} className="ui-button">
                <Users aria-hidden="true" className="h-4 w-4" />{t('project.members')}
              </button>
            )}
            {(isDashboard || projectView) && (
              <button type="button" onClick={isDashboard ? () => openProjectDialog('new') : openNewTask}
                className="ui-button ui-button--primary">
                <Plus aria-hidden="true" className="h-4 w-4" />{isDashboard ? t('action.new_project') : t('action.push_task')}
              </button>
            )}
            <button type="button" aria-haspopup="dialog" aria-expanded={showNotifications}
              aria-label={workspace.unreadNotifications
                ? t('notifications.count', { count: workspace.unreadNotifications }) : t('notifications.title')}
              title={t('notifications.title')} onClick={() => setShowNotifications(true)}
              className="ui-button ui-button--quiet ui-icon-button relative">
              <Bell aria-hidden="true" className="h-4 w-4" />
              {workspace.unreadNotifications > 0 && (
                <span className="ui-notification-count" aria-hidden="true">
                  {workspace.unreadNotifications > 99 ? '99+' : workspace.unreadNotifications}
                </span>
              )}
            </button>
            <button type="button" aria-label={t('auth.sign_out')} title={t('auth.sign_out')} disabled={busy}
              onClick={() => { dismissTaskLink(); void mutate(() => api.logout()); }} className="ui-button ui-button--quiet ui-icon-button">
              <LogOut aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {projectView && (
            <nav aria-label={t('view.project_views')} className="ui-view-tabs ui-project-tabs ui-divider flex shrink-0 flex-wrap border-b">
              {[
                { id: ViewType.BOARD, label: t('view.board'), icon: Layout },
                { id: ViewType.LIST, label: t('view.list'), icon: List },
                { id: ViewType.GANTT, label: t('view.gantt'), icon: GanttChartSquare },
              ].map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" onClick={() => selectView(id)} aria-pressed={activeView === id}
                  className="ui-button ui-button--quiet ui-project-tab">
                  <Icon aria-hidden="true" className="h-3.5 w-3.5" />{label}
                </button>
              ))}
            </nav>
          )}
          {visibleError && <p role="alert" className="ui-error m-2">{visibleError}</p>}
          {unavailableTaskLink && <p role="alert" className="ui-error m-2">{t('task.link_unavailable')}</p>}
          <div key={activeView} className="ui-workspace-view flex min-h-0 flex-1 flex-col">
            {renderContent()}
          </div>
        </div>
      </div>

      {showNotifications && (
        <NotificationsDialog workspace={workspace} onRefresh={refreshWorkspace}
          onClose={() => setShowNotifications(false)}
          onOpenTask={item => {
            dismissTaskLink();
            setShowNotifications(false);
            setMutationError(null);
            setIncomingTaskLink({ projectId: item.projectId, taskId: item.taskId });
          }} />
      )}
      {projectDialog && (projectDialog === 'new' || activeProject) && (
        <ProjectDialog
          key={projectDialog === 'new' ? 'new' : activeProject?.id}
          project={projectDialog === 'new' ? undefined : activeProject}
          members={workspace.membersByProject[activeProjectId] ?? []}
          currentUserId={workspace.currentUser.id}
          busy={busy}
          error={error}
          onClose={() => setProjectDialog(null)}
          onSave={saveProject}
          onAddMember={async email => Boolean(await mutate(() => api.addMember(activeProjectId, email)))}
          onRemoveMember={async userId => { await mutate(() => api.removeMember(activeProjectId, userId)); }}
          onRoleChange={async (userId, role) => { await mutate(() => api.setMemberRole(activeProjectId, userId, role)); }}
        />
      )}
      <NewTaskModal isOpen={isTaskModalOpen && Boolean(activeProject)} projectName={activeProject?.name}
        busy={busy} error={error} tagOptions={tagOptions}
        onClose={() => setIsTaskModalOpen(false)}
        onSave={async fields => Boolean(await mutate(() => api.createTask(activeProjectId, fields)))}
      />
      <TaskDetailModal
        key={selectedTask?.id}
        task={selectedTask}
        creatorName={selectedTask?.createdById ? users[selectedTask.createdById]?.name : undefined}
        members={workspace.membersByProject[selectedTask?.projectId ?? ''] ?? []}
        currentUserId={workspace.currentUser.id}
        tagOptions={detailTags}
        busy={busy}
        error={error}
        onClose={closeTask}
        onArchive={requestArchive}
        onUpdateTask={updateTask}
        onUpload={async file => selectedTask ? Boolean(await mutate(() => api.uploadAttachment(selectedTask.projectId, selectedTask.id, file))) : false}
        onPostComment={async (body, mentionedUserIds) => selectedTask
          ? Boolean(await mutate(() => api.addComment(selectedTask.projectId, selectedTask.id, body, mentionedUserIds))) : false}
      />
      {archiveTaskId && (
        <ConfirmDialog title={t('task.archive')} message={t('task.delete_confirm')}
          onCancel={() => setArchiveTaskId(null)} onConfirm={() => { void confirmArchive(archiveTaskId); }} />
      )}
    </div>
  );
};

export default App;
