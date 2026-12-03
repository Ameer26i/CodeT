import { Maximize2, Minimize2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { getLang, type LangId } from '../../data/languages';
import { useFullscreenElement } from '../../hooks/useFullscreenElement';
import { useI18n } from '../../i18n';
import { CodeEditor } from './CodeEditor';
import { EditorToolbar, type ToolbarAction } from './EditorToolbar';

const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ينتظر لين السكرول يوكف (أو يمر ثانية كحد أقصى)
const scrollSettled = () =>
  new Promise<void>((resolve) => {
    let last = window.scrollY;
    let still = 0;
    const t0 = performance.now();
    const tick = () => {
      const y = window.scrollY;
      still = Math.abs(y - last) < 0.5 ? still + 1 : 0;
      last = y;
      if (still >= 6 || performance.now() - t0 > 1000) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

interface Props {
  title: string;
  lang: LangId;
  value: string;
  actions: ToolbarAction[];
  onChange?: (v: string) => void;
  readOnly?: boolean;
  height?: string;
  empty?: ReactNode;
  editorLanguage?: string;
  autoScrollToEnd?: boolean;
}

export function CodePanel({
  title,
  lang,
  value,
  actions,
  onChange,
  readOnly = false,
  height = '380px',
  empty,
  editorLanguage,
  autoScrollToEnd = false,
}: Props) {
  const { t } = useI18n();
  const monacoLanguage = editorLanguage ?? getLang(lang).monacoLanguage ?? lang;
  const { elementRef, isFullscreen, isClosing, toggleFullscreen } =
    useFullscreenElement<HTMLElement>();
  const showEmpty = readOnly && !value && empty;
  const restRectRef = useRef<DOMRect | null>(null);

  const openFullscreen = async () => {
    const el = elementRef.current;
    if (!el) return;
    if (!reducedMotion()) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await scrollSettled();
    }
    restRectRef.current = el.getBoundingClientRect();
    await toggleFullscreen();
  };

  // بعد التصغير: ينزل سكرول سلس ويخلي البانل بالنص
  const wasFullscreenRef = useRef(false);
  useEffect(() => {
    if (wasFullscreenRef.current && !isFullscreen) {
      const timer = window.setTimeout(() => {
        const el = elementRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const offset = Math.max(0, (window.innerHeight - rect.height) / 2);
        window.scrollTo({
          top: Math.max(0, rect.top + window.scrollY - offset),
          behavior: reducedMotion() ? 'auto' : 'smooth',
        });
      }, 100);
      wasFullscreenRef.current = isFullscreen;
      return () => window.clearTimeout(timer);
    }
    wasFullscreenRef.current = isFullscreen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFullscreen]);

  // الصندوق يتكشف من مكانه وحجمه الحالي لين يملي الشاشة
  useLayoutEffect(() => {
    const el = elementRef.current;
    const from = restRectRef.current;
    if (!isFullscreen || !el || !from || reducedMotion()) return;
    if (typeof el.animate !== 'function') return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    el.animate(
      [
        {
          clipPath: `inset(${from.top}px ${w - from.right}px ${h - from.bottom}px ${from.left}px round 12px)`,
        },
        { clipPath: 'inset(0px 0px 0px 0px round 0px)' },
      ],
      { duration: 500, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFullscreen]);
  const fullscreenAction: ToolbarAction = {
    key: readOnly ? 'expand-result' : 'expand-editor',
    label: readOnly
      ? t(isFullscreen ? 'ed.restoreResult' : 'ed.expandResult')
      : t(isFullscreen ? 'ed.restoreEditor' : 'ed.expandEditor'),
    icon: isFullscreen ? Minimize2 : Maximize2,
    onClick: () => void (isFullscreen ? toggleFullscreen() : openFullscreen()),
  };
  const panelActions = [...actions, fullscreenAction];

  const panel = (
    <section
      ref={elementRef}
      className={`min-w-0 w-full overflow-hidden bg-surface ${
        isFullscreen
          ? `${isClosing ? 'fullscreen-out' : ''} fixed inset-0 z-9999 flex h-dvh w-screen flex-col`
          : 'rounded-xl border border-line'
      }`}
    >
      <EditorToolbar title={title} lang={lang} actions={panelActions} />
      <div
        className={isFullscreen ? 'min-h-0 flex-1' : ''}
        style={isFullscreen ? undefined : { height }}
      >
        {showEmpty ? (
          <div className="grid h-full place-items-center">{empty}</div>
        ) : (
          <CodeEditor
            value={value}
            onChange={onChange}
            language={monacoLanguage}
            readOnly={readOnly}
            ariaLabel={title}
            autoScrollToEnd={autoScrollToEnd}
          />
        )}
      </div>
    </section>
  );

  return isFullscreen ? (
    <>
      <div
        aria-hidden
        style={{ height: restRectRef.current?.height ?? height }}
      />
      {createPortal(panel, document.body)}
    </>
  ) : (
    panel
  );
}
