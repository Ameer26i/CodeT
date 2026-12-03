import { Maximize2, Minimize2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { LangId } from '../../data/languages';
import { useFullscreenElement } from '../../hooks/useFullscreenElement';
import { useI18n } from '../../i18n';
import { CodeEditor } from './CodeEditor';
import { EditorToolbar, type ToolbarAction } from './EditorToolbar';

interface Props {
  title: string; lang: LangId; value: string; actions: ToolbarAction[];
  onChange?: (v: string) => void; readOnly?: boolean; height?: string; empty?: ReactNode;
  editorLanguage?: string; autoScrollToEnd?: boolean;
}

export function CodePanel({ title, lang, value, actions, onChange, readOnly = false, height = '380px', empty, editorLanguage = lang, autoScrollToEnd = false }: Props) {
  const { t } = useI18n();
  const { elementRef, isFullscreen, toggleFullscreen } =
    useFullscreenElement<HTMLElement>();
  const showEmpty = readOnly && !value && empty;
  const panelActions = readOnly
    ? [
        ...actions,
        {
          key: 'expand-result',
          label: t(isFullscreen ? 'ed.restoreResult' : 'ed.expandResult'),
          icon: isFullscreen ? Minimize2 : Maximize2,
          onClick: () => void toggleFullscreen(),
        },
      ]
    : actions;

  return (
    <section
      ref={elementRef}
      className={`overflow-hidden rounded-xl border border-line bg-surface ${isFullscreen ? 'flex h-dvh w-screen flex-col' : ''}`}
    >
      <EditorToolbar title={title} lang={lang} actions={panelActions} />
      <div
        className={isFullscreen ? 'min-h-0 flex-1' : ''}
        style={isFullscreen ? undefined : { height }}
      >
        {showEmpty ? <div className="grid h-full place-items-center">{empty}</div>
          : <CodeEditor value={value} onChange={onChange} language={editorLanguage} readOnly={readOnly} ariaLabel={title} autoScrollToEnd={autoScrollToEnd} />}
      </div>
    </section>
  );
}
