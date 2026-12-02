import {
  type ComponentType,
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Code2, Languages, Sparkles, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { useTheme } from '../theme/ThemeContext';
import EditorPage from './EditorPage';
import TranslatorPage from './TranslatorPage';
import GeneratorPage from './GeneratorPage';
import GradientASCII from '../components/effects/GradientASCII';
import { LOGO_LANGUAGES } from '../data/logoLanguages';
import LogoLoop from '../components/ui/LogoLoop';
import { LanguageToggle } from '../components/ui/LanguageToggle';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import SpecularButton from '../components/ui/SpecularButton';
import { TypewriterGradient } from '../components/ui/TypewriterGradient';

// Neutral ramp that ends in the accent, so the lime stays a small highlight (60-30-10).
const DARK_COLORS = ['#303136', '#A1A1AA', '#F5F5F5', '#C6F432'];
const LIGHT_COLORS = ['#D4D4D8', '#A1A1AA', '#71717A', '#A8D927'];

type TabId = 'code' | 'translator' | 'generator';

type LogoLoopProps = {
  logos: typeof LOGO_LANGUAGES;
  speed: number;
  logoHeight: number;
  gap: number;
  scaleOnHover?: boolean;
  magnify?: number;
  labels?: string;
  fadeOut?: boolean;
  fadeOutWidth?: number;
  draggable?: boolean;
  intro?: boolean;
  ariaLabel?: string;
};

const TypedLogoLoop = LogoLoop as unknown as ComponentType<LogoLoopProps>;

const TABS = [
  {
    id: 'code',
    Page: EditorPage,
    Icon: Code2,
    en: 'Code',
    ar: 'كود',
  },
  {
    id: 'translator',
    Page: TranslatorPage,
    Icon: Languages,
    en: 'Code Translator',
    ar: 'مترجم الأكواد',
  },
  {
    id: 'generator',
    Page: GeneratorPage,
    Icon: Sparkles,
    en: 'Code Generator',
    ar: 'مولّد الأكواد',
  },
] as const;

export default function HomePage() {
  const { t, dir } = useI18n();
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  const [morphed, setMorphed] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [closing, setClosing] = useState(false);
  const [bgHeight, setBgHeight] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const returnedRef = useRef(false);
  const btnWrapRef = useRef<HTMLDivElement>(null);
  const btnRectRef = useRef<DOMRect | null>(null);
  const boxAnimationRef = useRef<Animation | null>(null);
  const contentAnimationsRef = useRef<Animation[]>([]);
  const scrollTargetRef = useRef(0);
  const scrollRafRef = useRef(0);
  const slotRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  const stopScroll = useCallback(() => {
    cancelAnimationFrame(scrollRafRef.current);
    scrollRafRef.current = 0;
  }, []);

  const driveScroll = useCallback(() => {
    stopScroll();
    const tick = () => {
      const animation = boxAnimationRef.current;
      if (!animation) return;
      const progress = animation.effect?.getComputedTiming().progress ?? 0;
      window.scrollTo(0, scrollTargetRef.current * progress);
      if (animation.playState === 'running') {
        scrollRafRef.current = requestAnimationFrame(tick);
      } else {
        scrollRafRef.current = 0;
      }
    };
    scrollRafRef.current = requestAnimationFrame(tick);
  }, [stopScroll]);

  const start = () => {
    if (erasing) return;
    setBgHeight(rootRef.current?.clientHeight ?? null);
    setErasing(true);
  };

  const onErased = () => {
    const wrap = btnWrapRef.current;
    btnRectRef.current =
      wrap?.querySelector('button')?.getBoundingClientRect() ??
      wrap?.getBoundingClientRect() ??
      null;
    setMorphed(true);
    setOpen(true);
  };

  const finishClose = () => {
    returnedRef.current = true;
    setOpen(false);
    setMorphed(false);
    setErasing(false);
    setClosing(false);
    setBgHeight(null);
    btnRectRef.current = null;
  };

  const close = () => {
    if (closing) return;

    const boxAnimation = boxAnimationRef.current;
    if (
      !boxAnimation ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      window.scrollTo(0, 0);
      finishClose();
      return;
    }

    setClosing(true);
    setMorphed(false);
    stopScroll();
    const progress = boxAnimation.effect?.getComputedTiming().progress ?? 1;
    if (progress > 0.01) scrollTargetRef.current = window.scrollY / progress;
    const animations = [boxAnimation, ...contentAnimationsRef.current];
    animations.forEach((animation) => animation.reverse());
    driveScroll();
    void Promise.all(animations.map((animation) => animation.finished)).then(
      finishClose,
    );
  };
  const [tab, setTab] = useState<TabId>('code');
  const boxRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    boxAnimationRef.current = null;
    contentAnimationsRef.current = [];
    if (!open) return;
    const el = boxRef.current;
    const slot = slotRef.current;
    const frame = frameRef.current;
    const from = btnRectRef.current;
    if (!el || !slot || !frame || !from) return;

    const to = el.getBoundingClientRect();
    const slotRect = slot.getBoundingClientRect();
    scrollTargetRef.current = Math.max(
      0,
      to.top + window.scrollY - window.innerHeight * 0.08,
    );
    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      typeof el.animate !== 'function'
    ) {
      window.scrollTo(0, scrollTargetRef.current);
      return;
    }

    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const insetY = Math.max(0, (to.height - from.height) / 2);
    const insetX = Math.max(0, (to.width - from.width) / 2);
    const duration = 1200;
    const easing = 'cubic-bezier(0.65, 0, 0.35, 1)';
    const opts = { duration, easing, fill: 'both' } as const;

    // الصندوق يتكشف من حجم الزر لحجمه الكامل
    boxAnimationRef.current = el.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px)`,
          clipPath: `inset(${insetY}px ${insetX}px round 18px)`,
        },
        {
          transform: 'translate(0, 0)',
          clipPath: 'inset(0px 0px round 18px)',
        },
      ],
      opts,
    );

    // الإطار (SpecularButton حقيقي) يكبر بنفس الـ easing والمدة،
    // والنهاية بالنسبة المئوية حتى يتتبع الصندوق بعد ما تخلص الحركة
    const frameAnimation = frame.animate(
      [
        {
          left: `${from.left - slotRect.left}px`,
          top: `${from.top - slotRect.top}px`,
          width: `${from.width}px`,
          height: `${from.height}px`,
        },
        { left: '0px', top: '0px', width: '100%', height: '100%' },
      ],
      opts,
    );

    contentAnimationsRef.current = [
      ...Array.from(el.children).map((child) =>
        child.animate(
          [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }],
          { duration, easing: 'ease-out', fill: 'both' },
        ),
      ),
      frameAnimation,
    ];
    driveScroll();
  }, [open, driveScroll]);

  useEffect(() => {
    if (!open) {
      window.scrollTo(0, 0);
      return;
    }
    window.addEventListener('wheel', stopScroll, { passive: true });
    window.addEventListener('touchstart', stopScroll, { passive: true });
    return () => {
      stopScroll();
      window.removeEventListener('wheel', stopScroll);
      window.removeEventListener('touchstart', stopScroll);
    };
  }, [open, stopScroll]);

  const background = (
    <div
      className="pointer-events-none absolute inset-x-0 top-0"
      aria-hidden
      style={
        {
          height: bgHeight ?? '100%',
          '--bg-fade': morphed ? '60vh' : '0px',
          transition: morphed
            ? '--bg-fade 0.6s cubic-bezier(0.2, 0.7, 0.2, 1)'
            : '--bg-fade 0.6s ease-in 0.6s',
          WebkitMaskImage:
            'linear-gradient(to bottom, #000 calc(100% - var(--bg-fade)), transparent 100%)',
          maskImage:
            'linear-gradient(to bottom, #000 calc(100% - var(--bg-fade)), transparent 100%)',
        } as CSSProperties
      }
    >
      <GradientASCII
        colors={theme === 'dark' ? DARK_COLORS : LIGHT_COLORS}
        lightMode={theme === 'light'}
        shape="eclipse"
        {...({ morphed, morphSeconds: 1.2 } as object)}
        characters=" .:;/<>{}=#@"
        cellSize={16}
        density={0.75}
        glow={0.2}
      />
    </div>
  );

  if (open) {
    const Active = TABS.find((x) => x.id === tab)!.Page;
    return (
      <div
        ref={rootRef}
        className="relative flex min-h-112 flex-1 justify-center overflow-hidden"
      >
        {background}
        <div className="relative z-10 flex w-full max-w-6xl flex-col p-4">
          <div className="h-[60vh] shrink-0" aria-hidden />
          <div ref={slotRef} className="relative flex flex-1 flex-col">
            <div
              ref={frameRef}
              aria-hidden
              className="pointer-events-none absolute z-20"
              style={{ left: 0, top: 0, width: '100%', height: '100%' }}
            >
              <SpecularButton
                size="lg"
                tabIndex={-1}
                style={{ width: '100%', height: '100%' }}
                textColor={theme === 'dark' ? '#F5F5F5' : '#171717'}
                baseColor={theme === 'dark' ? '#525252' : '#D4D4D8'}
                intensity={0}
                idleIntensity={0}
                glow={0}
                followMouse={false}
                tintOpacity={0}
              >
                <span />
              </SpecularButton>
            </div>
            <div
              ref={boxRef}
              className="relative isolate flex flex-1 flex-col overflow-hidden rounded-[18px]"
            >
              <div
                aria-hidden
                className="absolute inset-0 -z-10 bg-surface/95"
              />
              <div
                role="tablist"
                className="flex flex-wrap items-center gap-2 border-b border-black/10 p-2 dark:border-white/10"
              >
                {TABS.map(({ id, Icon, en, ar }) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                    className={
                      'inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ' +
                      (tab === id
                        ? 'bg-accent text-accent-fg'
                        : 'text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10')
                    }
                  >
                    <Icon className="size-4" aria-hidden />
                    {dir === 'rtl' ? ar : en}
                  </button>
                ))}
                <button
                  onClick={close}
                  aria-label="Close"
                  disabled={closing}
                  className="ms-auto rounded-lg p-1.5 text-zinc-500 transition hover:bg-black/5 disabled:pointer-events-none disabled:opacity-50 dark:hover:bg-white/10"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              <div className="flex-1 p-4">
                <Active />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const soft = returnedRef.current ? ' soft-in' : '';

  return (
    <div
      ref={rootRef}
      className="relative flex min-h-112 flex-1 items-center justify-center overflow-hidden"
    >
      {background}
      <h1 className="sr-only">Code Translator</h1>
      <div
        className={`absolute inset-e-4 top-4 z-20 flex items-center gap-2 transition-opacity duration-500${soft} ${erasing ? 'pointer-events-none opacity-0' : ''}`}
      >
        <LanguageToggle />
        <ThemeToggle />
      </div>
      <div
        ref={btnWrapRef}
        className={`relative z-10 ${erasing ? 'pointer-events-none' : ''}`}
      >
        <SpecularButton
          onClick={start}
          size="lg"
          className="relative"
          textColor={theme === 'dark' ? '#F5F5F5' : '#171717'}
          lineColor={theme === 'dark' ? '#C6F432' : '#A8D927'}
          baseColor={theme === 'dark' ? '#525252' : '#D4D4D8'}
        >
          <TypewriterGradient
            text={t('home.cta')}
            erase={erasing}
            onErased={onErased}
            colors={
              theme === 'dark'
                ? ['#F5F5F5', '#C6F432', '#A1A1AA', '#F5F5F5']
                : ['#171717', '#71717A', '#A8D927', '#171717']
            }
          />
        </SpecularButton>
      </div>
      <div
        className={`absolute inset-x-0 bottom-5 z-10 transition-opacity duration-500${soft} ${erasing ? 'pointer-events-none opacity-0' : ''}`}
        dir="ltr"
      >
        <TypedLogoLoop
          logos={LOGO_LANGUAGES}
          speed={80}
          logoHeight={30}
          gap={38}
          scaleOnHover
          magnify={0.6}
          labels="inline"
          fadeOut
          fadeOutWidth={0.12}
          draggable
          intro
          ariaLabel={t('home.cta')}
        />
      </div>
    </div>
  );
}
