export type LangId =
  | 'assembly' | 'c' | 'sql' | 'matlab' | 'objectivec' | 'cpp' | 'perl'
  | 'bash' | 'haskell' | 'python' | 'html' | 'r' | 'lua' | 'ruby'
  | 'javascript' | 'java' | 'php' | 'csharp' | 'scala'
  | 'go' | 'rust' | 'dart' | 'kotlin' | 'elixir'
  | 'typescript' | 'swift';

export interface ProgLang {
  id: LangId;
  label: string;
  ext: string;
  badge: string;
  comment: string;
  commentEnd?: string;
  monacoLanguage?: string;
}

// Most ids match Monaco language ids; `monacoLanguage` covers exceptions and custom tokenizers.
export const LANGUAGES: ProgLang[] = [
  { id: 'assembly', label: 'Assembly', ext: 'asm', badge: 'ASM', comment: ';', monacoLanguage: 'assembly' },
  { id: 'c', label: 'C', ext: 'c', badge: 'C', comment: '//' },
  { id: 'sql', label: 'SQL', ext: 'sql', badge: 'SQL', comment: '--' },
  { id: 'matlab', label: 'MATLAB', ext: 'm', badge: 'MAT', comment: '%', monacoLanguage: 'matlab' },
  { id: 'objectivec', label: 'Objective-C', ext: 'm', badge: 'Obj-C', comment: '//', monacoLanguage: 'objective-c' },
  { id: 'cpp', label: 'C++', ext: 'cpp', badge: 'C+', comment: '//' },
  { id: 'perl', label: 'Perl', ext: 'pl', badge: 'Pl', comment: '#' },
  { id: 'bash', label: 'Bash', ext: 'sh', badge: 'Sh', comment: '#', monacoLanguage: 'shell' },
  { id: 'haskell', label: 'Haskell', ext: 'hs', badge: 'Hs', comment: '--', monacoLanguage: 'haskell' },
  { id: 'html', label: 'HTML', ext: 'html', badge: 'HTML', comment: '<!--', commentEnd: '-->' },
  { id: 'python', label: 'Python', ext: 'py', badge: 'Py', comment: '#' },
  { id: 'lua', label: 'Lua', ext: 'lua', badge: 'Lua', comment: '--' },
  { id: 'r', label: 'R', ext: 'r', badge: 'R', comment: '#' },
  { id: 'java', label: 'Java', ext: 'java', badge: 'Jv', comment: '//' },
  { id: 'javascript', label: 'JavaScript', ext: 'js', badge: 'JS', comment: '//' },
  { id: 'php', label: 'PHP', ext: 'php', badge: 'PHP', comment: '//' },
  { id: 'ruby', label: 'Ruby', ext: 'rb', badge: 'Rb', comment: '#' },
  { id: 'csharp', label: 'C#', ext: 'cs', badge: 'C#', comment: '//' },
  { id: 'scala', label: 'Scala', ext: 'scala', badge: 'Sc', comment: '//' },
  { id: 'go', label: 'Go', ext: 'go', badge: 'Go', comment: '//' },
  { id: 'rust', label: 'Rust', ext: 'rs', badge: 'Rs', comment: '//' },
  { id: 'dart', label: 'Dart', ext: 'dart', badge: 'Da', comment: '//' },
  { id: 'elixir', label: 'Elixir', ext: 'ex', badge: 'Ex', comment: '#' },
  { id: 'kotlin', label: 'Kotlin', ext: 'kt', badge: 'Kt', comment: '//' },
  { id: 'typescript', label: 'TypeScript', ext: 'ts', badge: 'TS', comment: '//' },
  { id: 'swift', label: 'Swift', ext: 'swift', badge: 'Sw', comment: '//' },
];

export const isLangId = (id: string): id is LangId =>
  LANGUAGES.some((language) => language.id === id);

export const getLang = (id: LangId): ProgLang =>
  LANGUAGES.find((language) => language.id === id) ??
  LANGUAGES.find((language) => language.id === 'python') ??
  LANGUAGES[0];
