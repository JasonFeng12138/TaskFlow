import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import { Priority, type Tag, type TaskTemplate } from '../types';
import { api, apiErrorMessage, type TaskFields } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';
import PrioritySelect from './PrioritySelect';
import TagPicker from './TagPicker';
import TaskTag from './TaskTag';
import ScheduleFields, { invalidSchedule, type Schedule } from './ScheduleFields';
import ConfirmDialog from './ConfirmDialog';

interface NewTaskModalProps {
  isOpen: boolean;
  projectName?: string;
  busy: boolean;
  error: string;
  tagOptions: Tag[];
  onClose: () => void;
  onSave: (task: TaskFields) => Promise<boolean>;
}

export default function NewTaskModal({ isOpen, projectName, busy, error, tagOptions, onClose, onSave }: NewTaskModalProps) {
  const { language, t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState(Priority.MEDIUM);
  const [schedule, setSchedule] = useState<Schedule>({ plannedStartDate: '', dueDate: '' });
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [checklistItems, setChecklistItems] = useState<string[]>([]);
  const [currentCheckInput, setCurrentCheckInput] = useState('');
  const [templates, setTemplates] = useState<TaskTemplate[] | null>(null);
  const [templateId, setTemplateId] = useState('');
  const [templatesLoadingError, setTemplatesLoadingError] = useState(false);
  const [templateError, setTemplateError] = useState('');
  const [templateMessage, setTemplateMessage] = useState('');
  const [templateBusy, setTemplateBusy] = useState(false);
  const [templateRevision, setTemplateRevision] = useState(0);
  const [confirmation, setConfirmation] = useState<{ kind: 'apply' | 'delete'; template: TaskTemplate } | null>(null);
  const selectedTemplate = templates?.find(template => template.id === templateId);

  useEffect(() => {
    const element = dialog.current;
    if (!isOpen || !element) return;
    element.showModal();
    titleInput.current?.focus();
    return () => { element.close(); };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setConfirmation(null);
      setTemplateId('');
      setTemplates(null);
      setTemplateError('');
      setTemplateMessage('');
      return;
    }
    const controller = new AbortController();
    setTemplatesLoadingError(false);
    api.listTaskTemplates(controller.signal).then(result => {
      if (!controller.signal.aborted) setTemplates(result);
    }).catch(() => {
      if (!controller.signal.aborted) setTemplatesLoadingError(true);
    });
    return () => controller.abort();
  }, [isOpen, templateRevision]);

  function applyTemplate(template: TaskTemplate) {
    setTitle(template.title);
    setDescription(template.description);
    setPriority(template.priority);
    setSelectedTags(template.tags);
    setChecklistItems(template.checklist);
    setCurrentCheckInput('');
    setTemplateError('');
    setTemplateMessage(t('template.applied'));
  }

  function requestApply(template: TaskTemplate) {
    if (title || description || priority !== Priority.MEDIUM || selectedTags.length || checklistItems.length || currentCheckInput) {
      setConfirmation({ kind: 'apply', template });
    } else {
      applyTemplate(template);
    }
  }

  async function saveTemplate() {
    if (!title.trim() || !templates || templateBusy || busy) return;
    setTemplateBusy(true);
    setTemplateError('');
    setTemplateMessage('');
    try {
      const saved = await api.createTaskTemplate({
        title, description, priority, tags: selectedTags, checklist: checklistItems,
      });
      setTemplates(current => [...(current ?? []), saved].sort((left, right) => left.title.localeCompare(right.title, language)));
      setTemplateId(saved.id);
      setTemplateMessage(t('template.saved'));
    } catch (reason) {
      setTemplateError(apiErrorMessage(reason, t, 'template.save_failed'));
    } finally {
      setTemplateBusy(false);
    }
  }

  async function deleteTemplate(template: TaskTemplate) {
    setTemplateBusy(true);
    setTemplateError('');
    setTemplateMessage('');
    try {
      await api.deleteTaskTemplate(template.id);
      setTemplates(current => current?.filter(item => item.id !== template.id) ?? null);
      setTemplateId('');
      setTemplateMessage(t('template.deleted'));
    } catch (reason) {
      setTemplateError(apiErrorMessage(reason, t, 'template.delete_failed'));
    } finally {
      setTemplateBusy(false);
    }
  }

  function addChecklistItem() {
    const item = currentCheckInput.trim();
    if (!item) return;
    setChecklistItems(previous => [...previous, item]);
    setCurrentCheckInput('');
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || templateBusy || !title.trim() || invalidSchedule(schedule)) return;
    const saved = await onSave({
      title: title.trim(),
      description,
      priority,
      tags: selectedTags,
      plannedStartDate: schedule.plannedStartDate || null,
      dueDate: schedule.dueDate || null,
      assigneeIds: [],
      checklist: checklistItems.map(title => ({
        id: 'c-' + Date.now() + '-' + Math.random(),
        title,
        isCompleted: false,
      })),
    });
    if (saved) discardDraft();
  }

  function discardDraft() {
    setTitle('');
    setDescription('');
    setPriority(Priority.MEDIUM);
    setSchedule({ plannedStartDate: '', dueDate: '' });
    setSelectedTags([]);
    setChecklistItems([]);
    setCurrentCheckInput('');
    onClose();
  }

  if (!isOpen) return null;

  return (
    <dialog ref={dialog} aria-labelledby="new-task-heading" className="ui-dialog ui-dialog--form"
      onCancel={event => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (!templateBusy) onClose();
      }}>
      <header className="ui-dialog-header shrink-0">
        <div className="min-w-0">
          <h2 id="new-task-heading" className="ui-title">{t('task.create')}</h2>
          {projectName && <p className="ui-meta mt-0.5 break-words">{projectName}</p>}
        </div>
        <button type="button" aria-label={t('common.close')} onClick={onClose} disabled={templateBusy}
          className="ui-button ui-button--close ui-icon-button">
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </header>

      <form id="new-task-form" onSubmit={handleSubmit} className="ui-dialog-body min-h-0 space-y-3.5 overflow-y-auto">
        {templatesLoadingError && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="ui-error" role="alert">{t('template.load_failed')}</p>
            <button type="button" className="ui-button ui-button--small"
              onClick={() => setTemplateRevision(value => value + 1)}>{t('comments.retry')}</button>
          </div>
        )}
        {!!templates?.length && (
          <div className="ui-divider space-y-1.5 border-b pb-3">
            <label htmlFor="new-task-template" className="ui-label">{t('template.title')}</label>
            <div className="flex flex-wrap items-center gap-2">
              <span className="ui-select min-w-32 flex-1">
                <select id="new-task-template" className="ui-field" value={templateId} disabled={busy || templateBusy}
                  onChange={event => setTemplateId(event.target.value)}>
                  <option value="">{t('template.choose')}</option>
                  {templates.map(template => <option key={template.id} value={template.id}>{template.title}</option>)}
                </select>
                <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
              </span>
              <button type="button" className="ui-button" disabled={!selectedTemplate || busy || templateBusy}
                onClick={() => { if (selectedTemplate) requestApply(selectedTemplate); }}>{t('template.apply')}</button>
              <button type="button" className="ui-button ui-button--danger-quiet" disabled={!selectedTemplate || busy || templateBusy}
                onClick={() => { if (selectedTemplate) setConfirmation({ kind: 'delete', template: selectedTemplate }); }}>
                {t('template.delete')}
              </button>
            </div>
          </div>
        )}
        <div className="space-y-1">
          <label htmlFor="new-task-title" className="ui-label">{t('label.title')}</label>
          <input ref={titleInput} id="new-task-title" className="ui-field" value={title} required maxLength={240}
            placeholder={t('task.title_placeholder')} onChange={event => setTitle(event.target.value)} />
        </div>

        <div className="space-y-1">
          <label htmlFor="new-task-description" className="ui-label">{t('label.description')}</label>
          <textarea id="new-task-description" rows={3} maxLength={20000} className="ui-field" value={description}
            placeholder={t('task.description_placeholder')} onChange={event => setDescription(event.target.value)} />
        </div>

        <div className="ui-divider grid items-start gap-3 border-t pt-3 min-[560px]:grid-cols-[minmax(0,1fr)_minmax(7rem,0.42fr)]">
          <ScheduleFields value={schedule} onChange={setSchedule} disabled={busy} />
          <div className="space-y-1">
            <label htmlFor="new-task-priority" className="ui-label">{t('label.priority')}</label>
            <PrioritySelect id="new-task-priority" value={priority} disabled={busy} onChange={setPriority} />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="new-task-tags" className="ui-label">{t('label.tags')}</label>
          {selectedTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selectedTags.map(name => (
                <TaskTag key={name} name={name} onRemove={() => setSelectedTags(previous => previous.filter(tag => tag !== name))} />
              ))}
            </div>
          )}
          <TagPicker id="new-task-tags" tags={tagOptions} selected={selectedTags} disabled={busy}
            onSelect={name => {
              setSelectedTags(previous => [...new Set([...previous, name])]);
              return true;
            }} />
        </div>

        <div className="ui-divider space-y-1.5 border-t pt-3">
          <h3 className="ui-section-title">{t('label.checklist')}</h3>
          <ul className="space-y-1">
            {checklistItems.map((item, index) => (
              <li key={index} className="ui-check justify-between">
                <span className="min-w-0 break-words">{item}</span>
                <button type="button" aria-label={t('checklist.remove', { name: item })}
                  className="ui-button ui-button--quiet ui-button--small ui-icon-button"
                  onClick={() => setChecklistItems(previous => previous.filter((_, itemIndex) => itemIndex !== index))}>
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <input aria-label={t('checklist.item')} placeholder={t('checklist.add')} maxLength={240}
              className="ui-field" value={currentCheckInput} onChange={event => setCurrentCheckInput(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                  event.preventDefault();
                  addChecklistItem();
                }
              }} />
            <button type="button" aria-label={t('checklist.add')} onClick={addChecklistItem}
              disabled={!currentCheckInput.trim()} className="ui-button ui-icon-button">
              <Plus aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </div>
      </form>

      {(error || templateError) && <p role="alert" className="ui-error mx-4 mb-2">{error || templateError}</p>}
      {templateMessage && <p role="status" className="ui-meta mx-4 mb-2">{templateMessage}</p>}
      <footer className="ui-dialog-footer flex shrink-0 flex-wrap justify-end gap-2">
        <button type="button" onClick={() => { void saveTemplate(); }}
          disabled={!templates || busy || templateBusy || !title.trim()}
          className="ui-button ui-button--quiet mr-auto">{t('template.save')}</button>
        <button type="button" onClick={discardDraft} disabled={busy || templateBusy} className="ui-button">{t('task.discard')}</button>
        <button type="submit" form="new-task-form" disabled={busy || templateBusy || !title.trim() || invalidSchedule(schedule)}
          className="ui-button ui-button--primary">{t('task.save')}</button>
      </footer>
      {confirmation && (
        <ConfirmDialog title={t('template.' + confirmation.kind)}
          message={t('template.' + confirmation.kind + '_confirm', { name: confirmation.template.title })}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => {
            setConfirmation(null);
            if (confirmation.kind === 'apply') applyTemplate(confirmation.template);
            else void deleteTemplate(confirmation.template);
          }} />
      )}
    </dialog>
  );
}
