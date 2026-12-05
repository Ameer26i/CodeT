import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, Minimize2 } from 'lucide-react';
import { useI18n } from '../../i18n';
import { EditorToolbar, type ToolbarAction } from './EditorToolbar';

const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; media-src data: blob:; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'";

// الـ iframe بدون allow-same-origin، فـ localStorage يرمي خطأ. نعوّضه بنسخة بالذاكرة.
const STORAGE_SHIM = `<script>(function(){function m(){var d={};return{getItem:function(k){return k in d?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}['localStorage','sessionStorage'].forEach(function(n){try{void window[n]}catch(e){Object.defineProperty(window,n,{value:m(),configurable:true})}})})()</script>`;

function previewDocument(source: string) {
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${CSP}">${STORAGE_SHIM}${source}`;
}

export function HtmlPreviewPanel({ source }: { source: string }) {
  const { t, dir } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const title = t('ed.preview');

  // Esc يسكّر التكبير، ونمنع سكرول الصفحة من تحت
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [expanded]);

  const actions: ToolbarAction[] = [
    {
      key: 'preview-size',
      label: t(expanded ? 'ed.restoreResult' : 'ed.expandResult'),
      icon: expanded ? Minimize2 : Maximize2,
      onClick: () => setExpanded((v) => !v),
    },
  ];

  const panel = (
    <section
      dir={dir}
      className={
        expanded
          ? 'fixed inset-0 z-100 flex flex-col overflow-hidden bg-surface'
          : 'overflow-hidden rounded-xl border border-line bg-surface'
      }
    >
      <EditorToolbar
        title={title}
        lang="html"
        actions={actions}
        showLanguage={false}
      />
      {source ? (
        <iframe
          key={source}
          title={title}
          sandbox="allow-scripts allow-modals"
          srcDoc={previewDocument(source)}
          onLoad={(e) => {
            // احتياط: يجبر المتصفح يعيد الرسم إذا الـ iframe ظل أبيض
            const el = e.currentTarget;
            el.style.visibility = 'hidden';
            void el.offsetHeight;
            el.style.visibility = '';
          }}
          className={`block w-full border-0 bg-white dark:bg-zinc-950 ${expanded ? 'min-h-0 flex-1' : 'h-130'}`}
        />
      ) : (
        <div
          className={`bg-white dark:bg-zinc-950 ${expanded ? 'min-h-0 flex-1' : 'h-130'}`}
        />
      )}
    </section>
  );

  return expanded ? createPortal(panel, document.body) : panel;
}
