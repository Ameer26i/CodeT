import { Maximize2, Minimize2 } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useFullscreenElement } from '../../hooks/useFullscreenElement';
import { EditorToolbar, type ToolbarAction } from './EditorToolbar';

const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; media-src data: blob:; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'";

function previewDocument(source: string) {
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${CSP}">${source}`;
}

export function HtmlPreviewPanel({ source }: { source: string }) {
  const { t } = useI18n();
  const { elementRef, isFullscreen, toggleFullscreen } =
    useFullscreenElement<HTMLElement>();
  const title = t('ed.preview');

  const actions: ToolbarAction[] = [
    {
      key: 'preview-size',
      label: t(isFullscreen ? 'ed.restoreResult' : 'ed.expandResult'),
      icon: isFullscreen ? Minimize2 : Maximize2,
      onClick: () => void toggleFullscreen(),
    },
  ];

  return (
    <section
      ref={elementRef}
      className={`overflow-hidden rounded-xl border border-line bg-surface ${isFullscreen ? 'flex h-dvh w-screen flex-col' : ''}`}
    >
      <EditorToolbar
        title={title}
        lang="html"
        actions={actions}
        showLanguage={false}
      />
      <iframe
        title={title}
        sandbox="allow-scripts allow-modals"
        srcDoc={previewDocument(source)}
        className={`block w-full border-0 bg-white dark:bg-zinc-950 ${isFullscreen ? 'min-h-0 flex-1' : 'h-130'}`}
      />
    </section>
  );
}
