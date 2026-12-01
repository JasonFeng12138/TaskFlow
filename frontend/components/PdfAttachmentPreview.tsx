import { useEffect, useRef, useState } from 'react';
import { AnnotationMode, GlobalWorkerOptions, getDocument, version } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

GlobalWorkerOptions.workerSrc = workerUrl;
const resources = import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : '/assets/pdfjs-' + version + '/';

export default function PdfAttachmentPreview({ url }: { url: string }) {
  const { t } = useLanguage();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [rendered, setRendered] = useState(0);
  const [documentFailed, setDocumentFailed] = useState(false);
  const [failedPage, setFailedPage] = useState(0);

  useEffect(() => {
    let active = true;
    const loading = getDocument({
      url,
      cMapUrl: resources + 'cmaps/',
      standardFontDataUrl: resources + 'standard_fonts/',
      wasmUrl: resources + 'wasm/',
      iccUrl: resources + 'iccs/',
      maxImageSize: 16 * 1024 * 1024,
      canvasMaxAreaInBytes: 64 * 1024 * 1024,
    });
    loading.promise.then(doc => { if (active) setPdf(doc); })
      .catch(() => { if (active) setDocumentFailed(true); });
    return () => {
      active = false;
      void loading.destroy().catch(() => {});
    };
  }, [url]);

  useEffect(() => {
    if (!pdf) return;
    let active = true;
    let render: RenderTask | undefined;
    async function drawPage() {
      const source = await pdf.getPage(page);
      if (!active || !canvas.current) return;
      const element = canvas.current;
      const natural = source.getViewport({ scale: 1 });
      const viewport = source.getViewport({ scale: 1440 / Math.max(natural.width, natural.height) });
      element.width = Math.ceil(viewport.width);
      element.height = Math.ceil(viewport.height);
      render = source.render({ canvas: element, viewport, annotationMode: AnnotationMode.DISABLE });
      await render.promise;
      if (active) setRendered(page);
    }
    void drawPage().catch(() => { if (active) setFailedPage(page); });
    return () => {
      active = false;
      render?.cancel();
    };
  }, [pdf, page]);

  const label = pdf && t('attachment.page_count', { page, total: pdf.numPages });
  const failed = documentFailed || failedPage === page;
  function turnPage(offset: number) {
    setRendered(0);
    setFailedPage(0);
    setPage(value => value + offset);
  }

  return (
    <div className="space-y-3">
      {pdf && pdf.numPages > 1 && (
        <nav aria-label={t('attachment.preview')} className="flex flex-wrap items-center justify-center gap-2">
          <button type="button" className="ui-button ui-button--small ui-icon-button" disabled={page === 1}
            onClick={() => turnPage(-1)} aria-label={t('attachment.previous_page')}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="ui-meta" role="status">{label}</span>
          <button type="button" className="ui-button ui-button--small ui-icon-button" disabled={page === pdf.numPages}
            onClick={() => turnPage(1)} aria-label={t('attachment.next_page')}>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </nav>
      )}
      {failed ? <p className="ui-error" role="alert">{t('attachment.preview_failed')}</p>
        : rendered !== page && <p className="ui-muted" role="status">{t('attachment.preview_loading')}</p>}
      <canvas ref={canvas} hidden={failed || rendered !== page} aria-label={label || undefined}
        className="mx-auto h-auto max-w-full rounded bg-white" />
    </div>
  );
}
