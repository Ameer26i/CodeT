import { useEffect, useId, useRef } from 'react';
import Editor, { type BeforeMount, type OnMount } from '@monaco-editor/react';
import { useTheme } from '../../theme/ThemeContext';
import {
  defineMonacoLanguages,
  defineMonacoThemes,
} from '../../theme/monacoThemes';
import { LoadingState } from '../feedback/States';

const beforeMount: BeforeMount = (monaco) => {
  defineMonacoThemes(monaco);
  defineMonacoLanguages(monaco);
};

interface Props {
  value: string;
  onChange?: (v: string) => void;
  language: string;
  readOnly?: boolean;
  ariaLabel: string;
  autoScrollToEnd?: boolean;
}

/** Always left-to-right, whatever the interface direction. */
export function CodeEditor({
  value,
  onChange,
  language,
  readOnly = false,
  ariaLabel,
  autoScrollToEnd = false,
}: Props) {
  const { theme } = useTheme();
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const instanceId = useId();
  const revealEnd = () => {
    const editor = editorRef.current;
    const lastLine = editor?.getModel()?.getLineCount();
    if (editor && lastLine)
      editor.revealLineInCenterIfOutsideViewport(lastLine);
  };
  const onMount: OnMount = (editor) => {
    editorRef.current = editor;
    const textarea = editor.getDomNode()?.querySelector('textarea');
    if (textarea) {
      textarea.setAttribute(
        'id',
        `monaco-input-${instanceId.replace(/:/g, '')}`,
      );
      textarea.setAttribute('name', 'code-input');
    }
    if (autoScrollToEnd) revealEnd();
  };

  useEffect(() => {
    if (!autoScrollToEnd) return;
    const frame = requestAnimationFrame(revealEnd);
    return () => cancelAnimationFrame(frame);
  }, [autoScrollToEnd, value]);

  return (
    <div dir="ltr" data-lenis-prevent className="h-full">
      <Editor
        height="100%"
        value={value}
        language={language}
        loading={<LoadingState />}
        beforeMount={beforeMount}
        theme={theme === 'dark' ? 'ct-dark' : 'ct-light'}
        onChange={(v) => onChange?.(v ?? '')}
        onMount={onMount}
        options={{
          readOnly,
          ariaLabel,
          minimap: { enabled: false },
          fontSize: 14,
          lineNumbers: 'on',
          scrollBeyondLastLine: false,
          automaticLayout: true,
          padding: { top: 12 },
          tabSize: 4,
        }}
      />
    </div>
  );
}
