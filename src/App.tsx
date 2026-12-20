import { lazy, Suspense, useEffect, useRef, type ElementType } from 'react';
import Lenis from 'lenis';
import { useRoute, type Route } from './router';
import { Navbar } from './components/layout/Navbar';
import { FeaturesMenu } from './components/layout/FeaturesMenu';
import HomePage from './pages/HomePage';
import { loadAbout, loadEditor, loadGenerator } from './pages/loaders';

const EditorPage = lazy(loadEditor);
const GeneratorPage = lazy(loadGenerator);
const AboutPage = lazy(loadAbout);

const PAGES: Record<Route, ElementType> = {
  home: HomePage,
  code: EditorPage,
  generator: GeneratorPage,
  about: AboutPage,
};

export default function App() {
  const route = useRoute();
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    const lenis = new Lenis({
      autoRaf: true,
      lerp: 0.1,
      respectReducedMotion: true,
    });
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
      <main
        className={
          isHome
            ? 'relative flex flex-1 flex-col'
            : 'mx-auto w-full max-w-7xl flex-1 px-4 py-6'
        }
      >
        {!isHome && (
          <div className="mb-4">
            <FeaturesMenu route={route} />
          </div>
        )}
        <Suspense fallback={null}>
          <Page />
        </Suspense>
      </main>
    </div>
  );
}
