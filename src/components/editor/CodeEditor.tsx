import Editor, { type BeforeMount } from '@monaco-editor/react';
import { useTheme } from '../../theme/ThemeContext';
import { defineMonacoThemes } from '../../theme/monacoThemes';
import { LoadingState } from '../feedback/States';

const beforeMount: BeforeMount = (monaco) => defineMonacoThemes(monaco);

interface Props { value: string; onChange?: (v: string) => void; language: string; readOnly?: boolean; ariaLabel: string }

/** Always left-to-right, whatever the interface direction. */
export function CodeEditor({ value, onChange, language, readOnly = false, ariaLabel }: Props) {
  const { theme } = useTheme();
  return (
    <div dir="ltr" data-lenis-prevent className="h-full">
      <Editor
        height="100%" value={value} language={language} loading={<LoadingState />} beforeMount={beforeMount}
        theme={theme === 'dark' ? 'ct-dark' : 'ct-light'} onChange={(v) => onChange?.(v ?? '')}
        options={{ readOnly, ariaLabel, minimap: { enabled: false }, fontSize: 14, lineNumbers: 'on', scrollBeyondLastLine: false, automaticLayout: true, padding: { top: 12 }, tabSize: 4 }}
      />
    </div>
  );
}
