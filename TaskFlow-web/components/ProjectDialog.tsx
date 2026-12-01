import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, UserRoundPlus, X } from 'lucide-react';
import type { AssignableProjectRole, Project, ProjectMember } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { useFormValidation } from '../contexts/useFormValidation';
import Avatar from './Avatar';
import ConfirmDialog from './ConfirmDialog';

const assignableRoles = ['MEMBER', 'MANAGER'] as const;

export default function ProjectDialog({ project, members, currentUserId, busy, error, onClose, onSave, onAddMember, onRemoveMember, onRoleChange }: {
  project?: Project;
  members: ProjectMember[];
  currentUserId: string;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (name: string, description: string) => Promise<boolean>;
  onAddMember: (email: string) => Promise<boolean>;
  onRemoveMember: (id: string) => Promise<void>;
  onRoleChange: (id: string, role: AssignableProjectRole) => Promise<void>;
}) {
  const editable = !project || project.role === 'OWNER';
  const canManageRoles = project?.role === 'OWNER' || project?.role === 'MANAGER';
  const { t } = useLanguage();
  const validation = useFormValidation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [memberToRemove, setMemberToRemove] = useState<ProjectMember | null>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  async function saveProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name')).trim();
    if (name && await onSave(name, String(data.get('description'))) && !project) onClose();
  }

  async function addMember(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = String(new FormData(form).get('email')).trim();
    if (await onAddMember(email)) form.reset();
  }

  const projectForm = (
    <form className="space-y-3" onSubmit={saveProject} {...validation}>
      <label className="ui-label block">{t('project.name')}
        <input name="name" required maxLength={100} defaultValue={project?.name} className="ui-field mt-1" />
      </label>
      <div>
        <label htmlFor="project-description" className="ui-label block">{t('project.description')}</label>
        <textarea id="project-description" name="description" rows={2} maxLength={2000} defaultValue={project?.description} className="ui-field mt-1" />
      </div>
      <button type="submit" disabled={busy} className="ui-button ui-button--primary">
        {t(project ? 'project.save' : 'project.create')}
      </button>
    </form>
  );

  return (
    <dialog ref={dialog} aria-labelledby="project-dialog-title" className="ui-dialog ui-dialog--form"
      onCancel={event => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}>
      <header className="ui-dialog-header shrink-0">
        <div className="min-w-0">
          <h2 id="project-dialog-title" className="ui-title">{t(project ? 'project.members' : 'action.new_project')}</h2>
          {project && <p className="ui-meta mt-0.5 break-words">{project.name}</p>}
        </div>
        <button type="button" aria-label={t('project.close')} onClick={onClose}
          className="ui-button ui-button--close ui-icon-button"><X aria-hidden="true" className="h-4 w-4" /></button>
      </header>
      <div className="ui-dialog-body min-h-0 space-y-3 overflow-y-auto">
        {error && <p role="alert" className="ui-error">{error}</p>}
        {project ? (
          <div className="space-y-4">
            {editable && (
              <form className="ui-divider flex flex-wrap items-end gap-2 border-b pb-3" onSubmit={addMember} {...validation}>
                <label className="ui-label min-w-0 flex-1 basis-48">{t('project.member_email')}
                  <input type="email" name="email" required className="ui-field mt-1" />
                </label>
                <button type="submit" disabled={busy} className="ui-button">
                  <UserRoundPlus aria-hidden="true" className="h-4 w-4" />{t('project.add_member')}
                </button>
              </form>
            )}
            <ul className="divide-y divide-[var(--ui-divider)]">
              {members.map(member => {
                const editRole = canManageRoles && member.role !== 'OWNER' && member.id !== currentUserId;
                return (
                  <li key={member.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                    <div className="flex min-w-0 flex-1 basis-40 items-center gap-2.5">
                      <span aria-hidden="true"><Avatar user={member} className="ui-avatar--profile" /></span>
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 break-words font-medium">
                          {member.name}
                          {!editRole && (
                            <span className="ui-badge" data-tone={member.role === 'OWNER' ? 'blue' : member.role === 'MANAGER' ? 'purple' : 'slate'}>
                              {t('project.' + member.role.toLowerCase())}
                            </span>
                          )}
                        </p>
                        <p className="ui-meta break-all">{member.email}</p>
                      </div>
                    </div>
                    {(editRole || (editable && member.role !== 'OWNER')) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {editRole && (
                          <span className="ui-select">
                            <select value={member.role} disabled={busy} className="ui-field"
                              aria-label={t('project.role_for', { name: member.name })}
                              onChange={event => {
                                const role = assignableRoles.find(value => value === event.target.value);
                                if (role) void onRoleChange(member.id, role);
                              }}>
                              {assignableRoles.map(role => <option value={role} key={role}>{t('project.' + role.toLowerCase())}</option>)}
                            </select>
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        )}
                        {editable && member.role !== 'OWNER' && (
                          <button type="button" disabled={busy} className="ui-button ui-button--danger-quiet ui-button--small shrink-0"
                            onClick={() => setMemberToRemove(member)}>
                            {t('project.remove_member')}
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {editable && (
              <details className="ui-surface px-3 py-2.5">
                <summary className="ui-section-title cursor-pointer">{t('project.info')}</summary>
                <div className="mt-3">{projectForm}</div>
              </details>
            )}
          </div>
        ) : projectForm}
      </div>
      {memberToRemove && (
        <ConfirmDialog title={t('project.remove_member')} message={t('project.remove_member_confirm', { name: memberToRemove.name })}
          onCancel={() => setMemberToRemove(null)}
          onConfirm={() => {
            setMemberToRemove(null);
            void onRemoveMember(memberToRemove.id);
          }} />
      )}
    </dialog>
  );
}
