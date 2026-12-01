import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { api, apiErrorMessage } from '../services/api';
import type { CommentPage, ProjectMember, Task } from '../types';

export default function TaskComments({ task, members, currentUserId, busy, onPost }: {
  task: Task;
  members: ProjectMember[];
  currentUserId: string;
  busy: boolean;
  onPost: (body: string, mentionedUserIds: string[]) => Promise<boolean>;
}) {
  const { language, t } = useLanguage();
  const [body, setBody] = useState('');
  const [mentionIds, setMentionIds] = useState<string[]>([]);
  const [before, setBefore] = useState<string | null>(null);
  const [page, setPage] = useState<CommentPage | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [revision, setRevision] = useState(0);
  const { projectId, id, commentCount } = task;
  const format = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });
  const canMention = members.filter(member => member.id !== currentUserId && (
    member.role === 'OWNER' || member.id === task.createdById || task.assigneeIds.includes(member.id)
  ));
  const selectedMentions = mentionIds.map(id => canMention.find(member => member.id === id))
    .filter((member): member is ProjectMember => member !== undefined);
  const candidates = canMention.filter(member => !mentionIds.includes(member.id));

  useEffect(() => {
    const controller = new AbortController();
    api.listComments(projectId, id, before, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setPage(result);
        setError(null);
      })
      .catch(reason => { if (!controller.signal.aborted) setError(reason); });
    return () => controller.abort();
  }, [projectId, id, before, commentCount, revision]);

  function changePage(cursor: string | null) {
    setPage(null);
    setError(null);
    setBefore(cursor);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    if (!text || busy || !await onPost(text, selectedMentions.map(member => member.id))) return;
    setBody('');
    setMentionIds([]);
    if (before) changePage(null);
    setRevision(revision => revision + 1);
  }

  return (
    <section className="space-y-2.5">
      <h3 className="ui-section-title flex items-center gap-2">
        {t('comments.title')} <span className="ui-badge" data-tone="slate">{commentCount}</span>
      </h3>
      {error ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="ui-error" role="alert">{apiErrorMessage(error, t, 'comments.load_failed')}</p>
          <button type="button" className="ui-button ui-button--small"
            onClick={() => { setError(null); setRevision(value => value + 1); }}>{t('comments.retry')}</button>
        </div>
      ) : !page ? <p className="ui-muted" role="status">{t('comments.loading')}</p>
        : page.items.length === 0 ? <p className="ui-muted">{t('comments.empty')}</p> : (
          <>
            {(page.nextBefore || before) && (
              <div className="flex flex-wrap gap-2">
                {page.nextBefore && <button type="button" className="ui-button ui-button--small"
                  onClick={() => changePage(page.nextBefore)}>{t('comments.older')}</button>}
                {before && <button type="button" className="ui-button ui-button--small"
                  onClick={() => changePage(null)}>{t('comments.latest')}</button>}
              </div>
            )}
            <ol className="divide-y divide-[var(--ui-divider)]">
              {page.items.map(comment => (
                <li key={comment.id} className="space-y-1 py-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="ui-label break-words">{comment.authorName ?? t('comments.unknown_author')}</span>
                    <time className="ui-meta" dateTime={comment.createdAt}>{format.format(new Date(comment.createdAt))}</time>
                  </div>
                  {comment.mentions.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {comment.mentions.map(member => (
                        <span key={member.id} className="ui-badge break-all" data-tone="blue">@{member.name}</span>
                      ))}
                    </div>
                  )}
                  <p className="whitespace-pre-wrap break-words">{comment.body}</p>
                </li>
              ))}
            </ol>
          </>
        )}
      {!task.isDeleted && (
        <form className="space-y-1.5" onSubmit={submit}>
          <label className="ui-label block">
            {t('comments.write')}
            <textarea rows={2} className="ui-field mt-1" maxLength={4000} value={body} disabled={busy}
              onChange={event => setBody(event.target.value)} />
          </label>
          {selectedMentions.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {selectedMentions.map(member => (
                <button key={member.id} type="button" disabled={busy} className="ui-button ui-button--small"
                  aria-label={t('comments.remove_mention', { name: member.name })}
                  onClick={() => setMentionIds(ids => ids.filter(id => id !== member.id))}>
                  @{member.name} <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {candidates.length > 0 && selectedMentions.length < 50 && (
              <div className="ui-select max-w-full">
                <select className="ui-field" aria-label={t('comments.mention')} value="" disabled={busy}
                  onChange={event => {
                    const id = event.target.value;
                    if (id) setMentionIds([...selectedMentions.map(member => member.id), id]);
                  }}>
                  <option value="">{t('comments.mention')}</option>
                  {candidates.map(member => <option key={member.id} value={member.id}>{member.name} ({member.email})</option>)}
                </select>
                <ChevronDown aria-hidden="true" className="h-4 w-4" />
              </div>
            )}
            <button type="submit" className="ui-button ui-button--primary ui-button--small ml-auto"
              disabled={busy || !body.trim()}>{t('comments.post')}</button>
          </div>
        </form>
      )}
    </section>
  );
}
