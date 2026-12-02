import type { Monaco } from '@monaco-editor/react';

// Monaco cannot read CSS variables, so these mirror the tokens in src/index.css.
export function defineMonacoThemes(monaco: Monaco): void {
  monaco.editor.defineTheme('ct-dark', {
    base: 'vs-dark', inherit: true,
    rules: [
      { token: 'comment', foreground: '71717A', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'C6F432' },
      { token: 'string', foreground: '86EFAC' },
      { token: 'number', foreground: 'FBBF24' },
    ],
    colors: {
      'editor.background': '#191A1D', 'editor.foreground': '#F5F5F5',
      'editorLineNumber.foreground': '#71717A', 'editorLineNumber.activeForeground': '#F5F5F5',
      'editorCursor.foreground': '#C6F432', 'editor.selectionBackground': '#C6F43238', 'editor.inactiveSelectionBackground': '#C6F43220',
      'editor.lineHighlightBackground': '#FFFFFF0A', 'editorIndentGuide.background1': '#303136', 'editorIndentGuide.activeBackground1': '#4B4C52',
      'editorWidget.background': '#191A1D', 'editorWidget.border': '#303136',
      'scrollbarSlider.background': '#30313680', 'scrollbarSlider.hoverBackground': '#A1A1AA55',
    },
  });
  monaco.editor.defineTheme('ct-light', {
    base: 'vs', inherit: true,
    rules: [
      { token: 'comment', foreground: '71717A', fontStyle: 'italic' },
      { token: 'keyword', foreground: '4D7C0F' },
      { token: 'string', foreground: 'B45309' },
    ],
    colors: {
      'editor.background': '#FFFFFF', 'editor.foreground': '#171717',
      'editorLineNumber.foreground': '#71717A', 'editorLineNumber.activeForeground': '#171717',
      'editorCursor.foreground': '#171717', 'editor.selectionBackground': '#A8D92755', 'editor.inactiveSelectionBackground': '#A8D92733',
      'editor.lineHighlightBackground': '#F7F8F5', 'editorIndentGuide.background1': '#E5E7EB', 'editorIndentGuide.activeBackground1': '#D1D5DB',
      'editorWidget.background': '#FFFFFF', 'editorWidget.border': '#E5E7EB',
    },
  });
}
