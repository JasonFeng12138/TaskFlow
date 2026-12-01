import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Download, X } from 'lucide-react';
import type { Attachment, OfficePreviewKind } from '../types';
import { api, apiErrorMessage } from '../services/api';
import type { readOfficePreview } from '../services/officePreview';
import { useLanguage } from '../contexts/LanguageContext';

const PdfPreview = lazy(() => import('./PdfAttachmentPreview'));
type OfficeData = ReturnType<typeof readOfficePreview>;
type PreviewData = { text: string } | { office: OfficeData };

function decodeText(data: ArrayBuffer) {
  const [first, second] = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  if (first === 0xff && second === 0xfe) return new TextDecoder('utf-16le').decode(data);
  if (first === 0xfe && second === 0xff) return new TextDecoder('utf-16be').decode(data);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return new TextDecoder('gb18030').decode(data);
  }
}

function OfficeContent({ preview }: { preview: OfficeData }) {
  const { t } = useLanguage();
  const [index, setIndex] = useState(0);
  const sectionId = useId();
  const section = preview.sections[index];
  return (
    <div className="space-y-3">
      <p className="ui-meta">{t('attachment.office_content')}</p>
      {preview.sections.length > 1 && (
        <div className="max-w-xs">
          <label htmlFor={sectionId} className="ui-label">{t('attachment.office_section')}</label>
          <span className="ui-select mt-1">
            <select id={sectionId} className="ui-field" value={index}
              onChange={event => setIndex(Number(event.target.value))}>
              {preview.sections.map((item, position) => (
                <option key={position} value={position}>
                  {item.name ?? t('attachment.slide_number', { page: position + 1 })}
                </option>
              ))}
            </select>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
      )}
      {section?.blocks.some(block => block.length > 0) ? section.blocks.map((block, blockIndex) => (
        typeof block === 'string'
          ? <p key={blockIndex} className="whitespace-pre-wrap break-words">{block || '\u00a0'}</p>
          : <div key={blockIndex} className="overflow-x-auto">
              <table className="w-full border-collapse text-start">
                <tbody>
                  {block.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((value, column) => (
                        <td key={column} className="ui-divider min-w-20 max-w-64 whitespace-pre-wrap break-words border px-2 py-1">
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
      )) : <p className="ui-muted">{t('attachment.preview_empty')}</p>}
      {(preview.truncated || section?.truncated) && <p className="ui-meta">{t('attachment.preview_truncated')}</p>}
    </div>
  );
}

function TextOrOfficePreview({ file, projectId, taskId }: {
  file: Attachment & { previewKind: 'text' | OfficePreviewKind };
  projectId: string;
  taskId: string;
}) {
  const { t } = useLanguage();
  const [data, setData] = useState<PreviewData | null>(null);
  const [error, setError] = useState<unknown>(null);
  const { id, previewKind } = file;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const bytes = await api.readAttachmentPreview(projectId, taskId, id, controller.signal);
      if (previewKind === 'text') return { text: decodeText(bytes) };
      const { readOfficePreview } = await import('../services/officePreview');
      if (controller.signal.aborted) return null;
      return { office: readOfficePreview(previewKind, bytes) };
    }
    load().then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(error => { if (!controller.signal.aborted) setError(error); });
    return () => controller.abort();
  }, [id, previewKind, projectId, taskId]);

  if (error) return <p className="ui-error" role="alert">{apiErrorMessage(error, t, 'attachment.preview_failed')}</p>;
  if (!data) return <p className="ui-muted" role="status">{t('attachment.preview_loading')}</p>;
  if ('office' in data) return <OfficeContent preview={data.office} />;
  return data.text
    ? <pre className="whitespace-pre-wrap break-words text-sm">{data.text}</pre>
    : <p className="ui-muted">{t('attachment.preview_empty')}</p>;
}

export default function AttachmentPreview({ file, projectId, taskId, onClose }: {
  file: Attachment;
  projectId: string;
  taskId: string;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [mediaFailed, setMediaFailed] = useState(false);
  const [mediaReady, setMediaReady] = useState(false);
  const url = api.attachmentPreviewUrl(projectId, taskId, file.id);
  const kind = file.previewKind;
  const mediaLoading = !mediaReady && !mediaFailed && (kind === 'image' || kind === 'audio' || kind === 'video');

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  function content() {
    if (mediaFailed) return <p className="ui-error" role="alert">{t('attachment.preview_failed')}</p>;
    const onError = () => setMediaFailed(true);
    const onReady = () => setMediaReady(true);
    switch (kind) {
      case 'image':
        return <img src={url} alt={file.name} className="mx-auto max-h-[70vh] max-w-full object-contain" onLoad={onReady} onError={onError} />;
      case 'video':
        return <video src={url} controls playsInline preload="metadata" aria-label={file.name}
          className="mx-auto max-h-[70vh] max-w-full" onLoadedMetadata={onReady} onError={onError} />;
      case 'audio':
        return <audio src={url} controls preload="metadata" aria-label={file.name} className="mx-auto w-full max-w-lg"
          onLoadedMetadata={onReady} onError={onError} />;
      case 'pdf':
        return (
          <Suspense fallback={<p className="ui-muted" role="status">{t('attachment.preview_loading')}</p>}>
            <PdfPreview url={url} />
          </Suspense>
        );
      case 'text':
      case 'docx':
      case 'xlsx':
      case 'pptx':
        return <TextOrOfficePreview file={{ ...file, previewKind: kind }} projectId={projectId} taskId={taskId} />;
      default:
        return <p className="ui-muted">{t('error.preview_unavailable')}</p>;
    }
  }

  return (
    <dialog ref={dialog} className="ui-dialog ui-attachment-preview overflow-hidden" aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose(); }}>
      <header className="ui-dialog-header flex-wrap">
        <h2 id={titleId} className="ui-heading min-w-0 flex-1 break-all">{file.name}</h2>
        <div className="flex shrink-0 items-center gap-1.5">
          <a className="ui-button ui-button--small" href={api.attachmentUrl(projectId, taskId, file.id)}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />{t('attachment.download')}
          </a>
          <button type="button" autoFocus className="ui-button ui-button--close ui-icon-button"
            aria-label={t('common.close')} onClick={onClose}><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      </header>
      <div className="ui-dialog-body min-h-0 flex-1 overflow-auto">
        {mediaLoading && <p className="ui-muted mb-2" role="status">{t('attachment.preview_loading')}</p>}
        {content()}
      </div>
    </dialog>
  );
}
