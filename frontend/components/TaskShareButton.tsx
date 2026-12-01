import { useState } from 'react';
import { Link2 } from 'lucide-react';
import type { Task } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { taskLink } from '../services/taskLinks';

export default function TaskShareButton({ task }: { task: Task }) {
  const { t } = useLanguage();
  const [result, setResult] = useState<'copied' | 'manual' | null>(null);
  const url = taskLink(task);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setResult('copied');
    } catch {
      setResult('manual');
    }
  }

  return (
    <>
      <button type="button" className="ui-button ui-button--quiet ui-button--small shrink-0"
        onClick={() => { void copy(); }}>
        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />{t('task.copy_link')}
      </button>
      {result === 'copied' && <p className="ui-meta w-full" role="status">{t('task.link_copied')}</p>}
      {result === 'manual' && (
        <label className="ui-label block w-full">
          {t('task.link_manual')}
          <input className="ui-field mt-1" value={url} readOnly onFocus={event => event.target.select()} />
        </label>
      )}
    </>
  );
}
