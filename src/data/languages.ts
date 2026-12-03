export type LangId = 'python' | 'cpp' | 'javascript' | 'java' | 'c' | 'csharp' | 'typescript' | 'html' | 'php' | 'go' | 'rust' | 'kotlin' | 'swift';

export interface ProgLang { id: LangId; label: string; ext: string; badge: string; comment: string; commentEnd?: string }

// `id` doubles as the Monaco language id.
export const LANGUAGES: ProgLang[] = [
  { id: 'python', label: 'Python', ext: 'py', badge: 'Py', comment: '#' },
  { id: 'cpp', label: 'C++', ext: 'cpp', badge: 'C+', comment: '//' },
  { id: 'javascript', label: 'JavaScript', ext: 'js', badge: 'JS', comment: '//' },
  { id: 'java', label: 'Java', ext: 'java', badge: 'Jv', comment: '//' },
  { id: 'c', label: 'C', ext: 'c', badge: 'C', comment: '//' },
  { id: 'csharp', label: 'C#', ext: 'cs', badge: 'C#', comment: '//' },
  { id: 'typescript', label: 'TypeScript', ext: 'ts', badge: 'TS', comment: '//' },
  { id: 'html', label: 'HTML', ext: 'html', badge: 'HTML', comment: '<!--', commentEnd: '-->' },
  { id: 'php', label: 'PHP', ext: 'php', badge: 'PHP', comment: '//' },
  { id: 'go', label: 'Go', ext: 'go', badge: 'Go', comment: '//' },
  { id: 'rust', label: 'Rust', ext: 'rs', badge: 'Rs', comment: '//' },
  { id: 'kotlin', label: 'Kotlin', ext: 'kt', badge: 'Kt', comment: '//' },
  { id: 'swift', label: 'Swift', ext: 'swift', badge: 'Sw', comment: '//' },
];

export const isLangId = (id: string): id is LangId =>
  LANGUAGES.some((language) => language.id === id);

export const getLang = (id: LangId): ProgLang => LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0];
