import React, { useEffect, useRef, useState } from 'react';
import { Download, Eye, Paperclip } from 'lucide-react';
import type { Attachment, ProjectMember, Task } from '../types';
import { api, apiErrorMessage } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';
import AttachmentPreview from './AttachmentPreview';

export default function TaskCollaboration({ task, members, busy, onAssigneesChange, onUpload }: {
  task: Task;
  members: ProjectMember[];
  busy: boolean;
  onAssigneesChange: (ids: string[]) => void;
  onUpload: (file: File) => Promise<boolean>;
}) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Attachment | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const { projectId, id, attachmentCount } = task;
  const { language, t } = useLanguage();
  const fileSize = new Intl.NumberFormat(language, { style: 'unit', unit: 'byte', unitDisplay: 'long' });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api.listAttachments(projectId, id).then(files => {
      if (active) setAttachments(files);
    }).catch(error => {
      if (active) setError(error);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [projectId, id, attachmentCount]);

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedFile && await onUpload(selectedFile)) {
      setSelectedFile(null);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  return (
    <div className="space-y-4">
      <fieldset disabled={busy || task.isDeleted}>
        <legend className="ui-section-title mb-1.5">{t('attachment.assignees')}</legend>
        <div className="flex flex-wrap gap-1.5">
          {members.map(member => (
            <label key={member.id} className="ui-check">
              <input type="checkbox" checked={task.assigneeIds.includes(member.id)} onChange={event => {
                const ids = event.target.checked ? [...task.assigneeIds, member.id] : task.assigneeIds.filter(id => id !== member.id);
                onAssigneesChange(ids);
              }} />
              {member.name}
            </label>
          ))}
        </div>
      </fieldset>
      <section>
        <h3 className="ui-section-title mb-1.5">{t('attachment.title')}</h3>
        {loading ? <p className="ui-muted">{t('attachment.loading')}</p> : attachments.length === 0 && error == null && (
          <p className="ui-muted">{t('attachment.empty')}</p>
        )}
        {error != null && <p role="alert" className="ui-error">{apiErrorMessage(error, t, 'error.attachments')}</p>}
        <ul className="space-y-1">
          {attachments.map(file => (
            <li key={file.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 py-1">
              <div className="flex min-w-0 flex-1 basis-48 items-start gap-2">
                <Paperclip className="ui-muted mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="break-all">{file.name}</p>
                  <p className="ui-meta">{fileSize.format(file.size)}</p>
                </div>
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-1">
                {file.previewKind && (
                  <button type="button" className="ui-button ui-button--small" onClick={() => setPreview(file)}
                    aria-label={t('attachment.preview_file', { name: file.name })}>
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />{t('attachment.preview')}
                  </button>
                )}
                <a className="ui-button ui-button--quiet ui-button--small" href={api.attachmentUrl(projectId, id, file.id)}
                  aria-label={t('attachment.download_file', { name: file.name })}>
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />{t('attachment.download')}
                </a>
              </div>
            </li>
          ))}
        </ul>
        {!task.isDeleted && (
          <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={upload}>
            <input ref={fileInput} type="file" hidden disabled={busy}
              onChange={event => setSelectedFile(event.target.files?.[0] ?? null)} />
            <button type="button" disabled={busy} onClick={() => fileInput.current?.click()}
              className="ui-button">{t('attachment.select')}</button>
            <span role="status" className="ui-meta min-w-0 flex-1 break-all">{selectedFile?.name ?? t('attachment.no_file')}</span>
            <button type="submit" disabled={busy || !selectedFile} className="ui-button ui-button--primary">{t('attachment.upload')}</button>
          </form>
        )}
      </section>
      {preview && <AttachmentPreview key={preview.id} file={preview} projectId={projectId} taskId={id}
        onClose={() => setPreview(null)} />}
    </div>
  );
}
