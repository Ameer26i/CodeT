import type { ReactNode } from 'react';
import type { LangId } from '../../data/languages';
import { CodeEditor } from './CodeEditor';
import { EditorToolbar, type ToolbarAction } from './EditorToolbar';

interface Props {
  title: string; lang: LangId; value: string; actions: ToolbarAction[];
  onChange?: (v: string) => void; readOnly?: boolean; height?: string; empty?: ReactNode;
}

export function CodePanel({ title, lang, value, actions, onChange, readOnly = false, height = '380px', empty }: Props) {
  const showEmpty = readOnly && !value && empty;
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface">
      <EditorToolbar title={title} lang={lang} actions={actions} />
      <div style={{ height }}>
        {showEmpty ? <div className="grid h-full place-items-center">{empty}</div>
          : <CodeEditor value={value} onChange={onChange} language={lang} readOnly={readOnly} ariaLabel={title} />}
      </div>
    </section>
  );
}
