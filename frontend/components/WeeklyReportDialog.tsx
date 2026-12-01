import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Download, X } from 'lucide-react';
import { dayMilliseconds, isoDay, mondayOf } from '../contexts/useCalendarDay';
import { useLanguage } from '../contexts/LanguageContext';
import { api, apiErrorMessage } from '../services/api';
import type { Project } from '../types';

export default function WeeklyReportDialog({ project, today, onClose }: {
  project: Project;
  today: number;
  onClose: () => void;
}) {
  const { language, t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [start, setStart] = useState(() => isoDay(mondayOf(today)));
  const [end, setEnd] = useState(() => isoDay(mondayOf(today) + 6 * dayMilliseconds));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const invalid = Boolean(start && end && start > end);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      pending.current?.abort();
      element?.close();
    };
  }, []);

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || invalid || !start || !end) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError(null);
    try {
      const { file, filename } = await api.weeklyReport(project.id, start, end, language, controller.signal);
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      onClose();
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason);
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="weekly-report-title" aria-describedby="weekly-report-period"
      className="ui-dialog ui-dialog--small overflow-auto" onCancel={event => { event.preventDefault(); onClose(); }}>
      <header className="ui-dialog-header">
        <div className="min-w-0">
          <h2 id="weekly-report-title" className="ui-title">{t('report.export')}</h2>
          <p className="ui-meta mt-0.5 break-words">{project.name}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t('common.close')} className="ui-button ui-button--close ui-icon-button">
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </header>
      <form onSubmit={download}>
        <div className="ui-dialog-body space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="ui-label block min-w-0">
              {t('report.start')}
              <input type="date" className="ui-field mt-1" value={start} onChange={event => setStart(event.target.value)}
                min="0001-01-01" max="9999-12-31" required disabled={busy} aria-invalid={invalid} />
            </label>
            <label className="ui-label block min-w-0">
              {t('report.end')}
              <input type="date" className="ui-field mt-1" value={end} onChange={event => setEnd(event.target.value)}
                min="0001-01-01" max="9999-12-31" required disabled={busy} aria-invalid={invalid} />
            </label>
          </div>
          {invalid && <p role="alert" className="ui-error">{t('report.invalid_range')}</p>}
          {error != null && <p role="alert" className="ui-error">{apiErrorMessage(error, t, 'report.failed')}</p>}
          <p id="weekly-report-period" className="ui-meta">{t('report.period_hint')}</p>
        </div>
        <footer className="ui-dialog-footer flex flex-wrap justify-end gap-2">
          <button type="button" className="ui-button" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" className="ui-button ui-button--primary" disabled={busy || invalid || !start || !end}>
            <Download aria-hidden="true" className="h-4 w-4" />{t(busy ? 'report.preparing' : 'report.download')}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
