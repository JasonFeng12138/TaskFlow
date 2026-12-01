import React, { useEffect, useId, useRef } from 'react';
import { useLanguage } from '../contexts/LanguageContext';

export default function ConfirmDialog({ title, message, onCancel, onConfirm }: {
  title: string;
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const labelId = useId();
  const messageId = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby={labelId} aria-describedby={messageId}
      onCancel={event => { event.preventDefault(); onCancel(); }}
      className="ui-dialog ui-dialog--small p-4">
      <h2 id={labelId} className="ui-heading">{title}</h2>
      <p id={messageId} className="ui-muted mt-2 break-words">{message}</p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancel} className="ui-button">
          {t('common.cancel')}
        </button>
        <button type="button" onClick={onConfirm} className="ui-button ui-button--danger">
          {title}
        </button>
      </div>
    </dialog>
  );
}
