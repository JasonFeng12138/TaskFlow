
export enum Status {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED'
}

export enum Priority {
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW'
}

export enum ViewType {
  DASHBOARD = 'DASHBOARD',
  MY_TASKS = 'MY_TASKS',
  BOARD = 'BOARD',
  LIST = 'LIST',
  GANTT = 'GANTT',
  SETTINGS = 'SETTINGS'
}

export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string;
  initials: string;
  color: string;
}

export interface ChecklistItem {
  id: string;
  title: string;
  isCompleted: boolean;
}

export interface Tag {
  id: string;
  name: string;
}

export interface Task {
  id: string;
  projectId: string;
  createdById: string | null;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  tags: string[];
  assigneeIds: string[];
  dueDate?: string | null;
  plannedStartDate?: string | null;
  attachmentCount: number;
  commentCount: number;
  completed?: boolean;
  progress?: number;
  position: number;
  version: number;
  checklist?: ChecklistItem[];
  isDeleted?: boolean;
  // Lifecycle timestamps
  createdAt: string;
  startedAt?: string | null;
  completedAt?: string | null;
  reopenedAt?: string | null;
  lastCompletedAt?: string | null;
  isReopened?: boolean;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  role: ProjectRole;
}

export type ProjectRole = 'OWNER' | 'MANAGER' | 'MEMBER';
export type AssignableProjectRole = Exclude<ProjectRole, 'OWNER'>;
export type ProjectMember = User & { role: ProjectRole };

export interface Workspace {
  currentUser: User;
  users: Record<string, User>;
  projects: Project[];
  membersByProject: Record<string, ProjectMember[]>;
  tasks: Task[];
  unreadNotifications: number;
}

export type OfficePreviewKind = 'docx' | 'xlsx' | 'pptx';
export type AttachmentPreviewKind = 'image' | 'pdf' | 'text' | 'audio' | 'video' | OfficePreviewKind;

export interface Attachment {
  id: string;
  name: string;
  size: number;
  createdAt: string;
  previewKind: AttachmentPreviewKind | null;
}

export interface TaskComment {
  id: string;
  authorId: string | null;
  authorName: string | null;
  body: string;
  createdAt: string;
  mentions: MemberReference[];
}

export interface CommentPage {
  items: TaskComment[];
  nextBefore: string | null;
}

export interface MemberReference {
  id: string;
  name: string;
}

export interface TaskNotification {
  id: string;
  kind: 'ASSIGNMENT' | 'MENTION' | 'DUE_SOON' | 'OVERDUE';
  projectId: string;
  projectName: string;
  taskId: string;
  taskTitle: string;
  actorName: string | null;
  reminderDueDate: string | null;
  createdAt: string;
  readAt: string | null;
}

export type TaskTemplateFields = Pick<Task, 'title' | 'description' | 'priority' | 'tags'> & { checklist: string[] };
export type TaskTemplate = TaskTemplateFields & { id: string };

export interface NotificationPage {
  items: TaskNotification[];
  nextBefore: string | null;
}

type Change<T> = { from: T; to: T };

export interface TaskActivityEntry {
  id: string;
  actorName: string | null;
  createdAt: string;
  changes: {
    assignees?: Change<MemberReference[]>;
    dueDate?: Change<string | null>;
    status?: Change<Status>;
    archived?: Change<boolean>;
  };
}

export interface TaskActivityPage {
  items: TaskActivityEntry[];
  nextBefore: string | null;
}
