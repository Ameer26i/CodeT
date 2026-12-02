import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { en } from './en';
import { ar } from './ar';

export type Key = keyof typeof en;
export type Lang = 'en' | 'ar';
type Dir = 'ltr' | 'rtl';

const dicts: Record<Lang, Record<Key, string>> = { en, ar };
export const translateKey = (lang: Lang, key: string): string =>
  Object.prototype.hasOwnProperty.call(dicts[lang], key)
    ? dicts[lang][key as Key]
    : key;

interface I18nValue { lang: Lang; dir: Dir; setLang: (l: Lang) => void; t: (k: Key) => string }
const I18nContext = createContext<I18nValue | null>(null);

const initialLang = (): Lang => {
  try { return localStorage.getItem('ct-lang') === 'ar' ? 'ar' : 'en'; } catch { return 'en'; }
};

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const dir: Dir = lang === 'ar' ? 'rtl' : 'ltr';
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try { localStorage.setItem('ct-lang', l); } catch { /* storage unavailable */ }
  }, []);
  const t = useCallback((k: Key) => dicts[lang][k], [lang]);
  const value = useMemo(() => ({ lang, dir, setLang, t }), [lang, dir, setLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
