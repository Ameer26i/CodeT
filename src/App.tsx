import { useEffect, useRef, type ComponentType } from 'react';
import Lenis from 'lenis';
import { useRoute, type Route } from './router';
import { Navbar } from './components/layout/Navbar';
import { FeaturesMenu } from './components/layout/FeaturesMenu';
import HomePage from './pages/HomePage';
import EditorPage from './pages/EditorPage';
import GeneratorPage from './pages/GeneratorPage';
import AboutPage from './pages/AboutPage';

const PAGES: Record<Route, ComponentType> = {
  home: HomePage, code: EditorPage, generator: GeneratorPage, about: AboutPage,
};

export default function App() {
  const route = useRoute();
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    const lenis = new Lenis({ autoRaf: true, lerp: 0.1, respectReducedMotion: true });
    lenisRef.current = lenis;
    return () => {
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (lenisRef.current) lenisRef.current.scrollTo(0, { immediate: true });
    else window.scrollTo(0, 0);
  }, [route]);
  const Page = PAGES[route];
  const isHome = route === 'home';
  return (
    <div className="flex min-h-dvh flex-col">
      {!isHome && <Navbar route={route} />}
      <main className={isHome ? 'relative flex flex-1 flex-col' : 'mx-auto w-full max-w-7xl flex-1 px-4 py-6'}>
        {!isHome && <div className="mb-4"><FeaturesMenu route={route} /></div>}
        <Page />
      </main>
      <footer className="border-t border-line py-4 text-center text-xs text-muted">Code Translator</footer>
    </div>
  );
}
