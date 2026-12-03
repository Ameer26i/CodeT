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

export function defineMonacoLanguages(monaco: Monaco): void {
  const languages = [
    {
      id: 'assembly',
      extensions: ['.asm', '.s', '.nasm'],
      aliases: ['Assembly', 'asm'],
      tokenizer: {
        root: [
          [/;.*$|\/\/.*$/, 'comment'],
          [/^\s*[.$A-Z_][\w.$]*:/i, 'type.identifier'],
          [/\b(?:section|global|extern|db|dw|dd|dq|times|equ|org|align|resb|resw|resd)\b/i, 'keyword'],
          [/\b(?:mov|lea|push|pop|call|ret|jmp|je|jne|jz|jnz|cmp|test|add|sub|mul|div|inc|dec|and|or|xor|not|syscall|nop)\b/i, 'keyword'],
          [/\b(?:r(?:[0-9]|1[0-5])(?:d|w|b)?|[re]?[abcd]x|[re]?[sd]i|[re]?[sb]p|eip|rip)\b/i, 'type'],
          [/0x[\da-f]+|\b\d+\b/i, 'number'],
          [/"([^"\\]|\\.)*"|'([^'\\]|\\.)*'/, 'string'],
          [/[A-Za-z_.$][\w.$]*/, 'identifier'],
        ],
      },
    },
    {
      id: 'matlab',
      extensions: ['.m'],
      aliases: ['MATLAB'],
      tokenizer: {
        root: [
          [/%.*$/, 'comment'],
          [/\b(?:break|case|catch|classdef|continue|else|elseif|end|for|function|global|if|otherwise|parfor|persistent|return|switch|try|while)\b/, 'keyword'],
          [/"([^"\\]|\\.)*"|'([^'\\]|\\.)*'/, 'string'],
          [/\b(?:true|false|NaN|Inf)\b/i, 'constant'],
          [/\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/, 'number'],
          [/[A-Za-z]\w*/, 'identifier'],
        ],
      },
    },
    {
      id: 'haskell',
      extensions: ['.hs', '.lhs'],
      aliases: ['Haskell'],
      tokenizer: {
        root: [
          [/--.*$/, 'comment'],
          [/\{-.*-\}/, 'comment'],
          [/\b(?:case|class|data|default|deriving|do|else|if|import|in|infix|instance|let|module|newtype|of|then|type|where)\b/, 'keyword'],
          [/"([^"\\]|\\.)*"/, 'string'],
          [/'(?:\\.|[^'\\])'/, 'string'],
          [/\b(?:True|False|Nothing|Just|Left|Right)\b/, 'constant'],
          [/\b\d+(?:\.\d+)?\b/, 'number'],
          [/[a-z_]\w*/, 'identifier'],
          [/[A-Z]\w*/, 'type.identifier'],
        ],
      },
    },
  ] as const;

  const registered = new Set(
    monaco.languages.getLanguages().map((language: { id: string }) => language.id),
  );
  for (const language of languages) {
    if (registered.has(language.id)) continue;
    monaco.languages.register({
      id: language.id,
      extensions: [...language.extensions],
      aliases: [...language.aliases],
    });
    monaco.languages.setMonarchTokensProvider(language.id, {
      tokenizer: language.tokenizer,
    });
  }
}
