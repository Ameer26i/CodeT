import { flushSync } from 'react-dom';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export type Theme = 'light' | 'dark';
interface ThemeValue { theme: Theme; toggle: (x?: number, y?: number) => void }
const ThemeContext = createContext<ThemeValue | null>(null);

// index.html applies the stored/system theme before first paint; React reads it back from the DOM.
const readTheme = (): Theme => (document.documentElement.classList.contains('dark') ? 'dark' : 'light');

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(readTheme);
  const busyRef = useRef(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
    try { localStorage.setItem('ct-theme', theme); } catch { /* storage unavailable */ }
  }, [theme]);

  const toggle = useCallback((x?: number, y?: number) => {
    if (busyRef.current) return;
    const wasDark = theme === 'dark';
    const next: Theme = wasDark ? 'light' : 'dark';

    const apply = () => {
      flushSync(() => setTheme(next));
      document.documentElement.classList.toggle('dark', next === 'dark');
      document.documentElement.style.colorScheme = next;
      try { localStorage.setItem('ct-theme', next); } catch { /* storage unavailable */ }
    };

    const root = document.documentElement;
    const viewTransition = (
      document as Document & {
        startViewTransition?: (callback: () => void) => { finished: Promise<void> };
      }
    ).startViewTransition;

    if (!viewTransition) {
      apply();
      return;
    }

    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const cx = x ?? vw / 2;
    const cy = y ?? vh / 2;
    const endRadius = Math.hypot(Math.max(cx, vw - cx), Math.max(cy, vh - cy));

    root.style.setProperty('--tx', `${cx}px`);
    root.style.setProperty('--ty', `${cy}px`);
    root.style.setProperty('--tr', `${endRadius}px`);

    busyRef.current = true;
    root.classList.add(wasDark ? 'theme-reveal' : 'theme-unreveal');
    const transition = viewTransition.call(document, apply);
    transition.finished.finally(() => {
      root.classList.remove('theme-reveal', 'theme-unreveal');
      busyRef.current = false;
    });
  }, [theme]);
  const value = useMemo(() => ({ theme, toggle }), [theme, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
