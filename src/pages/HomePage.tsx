import {
  type ComponentType,
  type CSSProperties,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { Code2, Languages, Sparkles, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { useTheme } from '../theme/ThemeContext';
import { loadEditor, loadGenerator, loadTranslator } from './loaders';
import GradientASCII from '../components/effects/GradientASCII';
import Heatwave, { warmHeatwave } from '../components/effects/Heatwave';
import { LOGO_LANGUAGES } from '../data/logoLanguages';
import LogoLoop from '../components/ui/LogoLoop';
import { LanguageToggle } from '../components/ui/LanguageToggle';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import SpecularButton from '../components/ui/SpecularButton';
import { TypewriterGradient } from '../components/ui/TypewriterGradient';
import { JellyTabs } from '../components/ui/JellyTabs';
import { MusicOrb } from '../components/ui/MusicOrb';
import TechText from '../components/ui/TechText';

const EditorPage = lazy(loadEditor);
const TranslatorPage = lazy(loadTranslator);
const GeneratorPage = lazy(loadGenerator);

// Neutral ramp that ends in the accent, so the lime stays a small highlight (60-30-10).
const DARK_COLORS = ['#303136', '#A1A1AA', '#F5F5F5', '#C6F432'];
const LIGHT_COLORS = ['#D4D4D8', '#A1A1AA', '#71717A', '#A8D927'];

type TabId = 'code' | 'translator' | 'generator';
type Side = 'left' | 'right';

const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const settle = (animation: Animation) => animation.finished.catch(() => {});
const offscreen = (side: Side, root: DOMRect, rect: DOMRect) =>
  side === 'right' ? root.right - rect.left + 8 : root.left - rect.right - 8;

const SLOT_MS = 800;

const SHORT_LABELS: Record<TabId, { en: string; ar: string }> = {
  code: { en: 'Code', ar: 'كود' },
  translator: { en: 'Translator', ar: 'مترجم' },
  generator: { en: 'Generator', ar: 'مولّد' },
};

const HEAT_MASK = `linear-gradient(to bottom,
  transparent 0%,
  rgba(0,0,0,0.02) 10%,
  rgba(0,0,0,0.08) 18%,
  rgba(0,0,0,0.2) 26%,
  rgba(0,0,0,0.4) 34%,
  rgba(0,0,0,0.65) 44%,
  rgba(0,0,0,0.85) 54%,
  rgba(0,0,0,0.96) 64%,
  #000 75%)`;

const BG_MASK = `linear-gradient(to bottom,
  #000 calc(100% - var(--bg-fade)),
  rgba(0,0,0,0.85) calc(100% - var(--bg-fade) * 0.8),
  rgba(0,0,0,0.6) calc(100% - var(--bg-fade) * 0.6),
  rgba(0,0,0,0.3) calc(100% - var(--bg-fade) * 0.4),
  rgba(0,0,0,0.1) calc(100% - var(--bg-fade) * 0.2),
  transparent 100%)`;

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

let warmed = false;
const warmUp = () => {
  if (warmed) return;
  warmed = true;
  void loadEditor().catch(() => {});
  void import('@monaco-editor/react')
    .then((m) => m.loader.init())
    .catch(() => {});
  const idle =
    window.requestIdleCallback ??
    ((cb: () => void) => window.setTimeout(cb, 200));
  idle(() => warmHeatwave());
};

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
  const { t, dir, lang, setLang } = useI18n();
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);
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
  const toolbarRef = useRef<HTMLDivElement>(null);
  const langRef = useRef<HTMLDivElement>(null);
  const themeRef = useRef<HTMLDivElement>(null);
  const aliveRef = useRef(true);
  const eraseDoneRef = useRef<(() => void) | null>(null);
  const [side, setSide] = useState<Side>(dir === 'rtl' ? 'left' : 'right');
  const [switching, setSwitching] = useState(false);
  const [langErasing, setLangErasing] = useState(false);
  const [labelLang, setLabelLang] = useState<'en' | 'ar'>(
    lang === 'en' ? 'ar' : 'en',
  );

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    const id = window.setTimeout(warmUp, 600);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    setSide(dir === 'rtl' ? 'left' : 'right');
  }, [dir]);

  useEffect(() => {
    setLabelLang(lang === 'en' ? 'ar' : 'en');
  }, [lang]);

  useLayoutEffect(() => {
    if (open) return;
    const root = rootRef.current;
    if (!root || reducedMotion()) return;
    const rootRect = root.getBoundingClientRect();
    [themeRef.current, langRef.current].forEach((el, i) => {
      if (!el || typeof el.animate !== 'function') return;
      const offset = offscreen(side, rootRect, el.getBoundingClientRect());
      el.animate(
        [
          { transform: `translateX(${offset}px)`, opacity: 0 },
          { transform: 'translateX(0)', opacity: 1 },
        ],
        {
          duration: 700,
          delay: 250 + i * 120,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards',
        },
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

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
    warmUp();
    if (erasing || switching) return;
    slideOut();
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

  const slideOut = () => {
    const root = rootRef.current;
    if (!root || reducedMotion()) return;
    const rootRect = root.getBoundingClientRect();
    [themeRef.current, langRef.current].forEach((el, i) => {
      if (!el || typeof el.animate !== 'function') return;
      const offset = offscreen(side, rootRect, el.getBoundingClientRect());
      el.animate(
        [
          { transform: 'translateX(0)' },
          { transform: `translateX(${offset}px)` },
        ],
        {
          duration: 500,
          delay: i * 90,
          easing: 'cubic-bezier(0.55, 0, 1, 0.45)',
          fill: 'forwards',
        },
      );
    });
  };

  const switchLanguage = async () => {
    if (switching || erasing) return;
    const next = lang === 'en' ? 'ar' : 'en';
    const root = rootRef.current;
    const toolbar = toolbarRef.current;
    const themeEl = themeRef.current;
    const langEl = langRef.current;
    if (
      !root ||
      !toolbar ||
      !themeEl ||
      !langEl ||
      reducedMotion() ||
      typeof themeEl.animate !== 'function'
    ) {
      setLang(next);
      return;
    }

    setSwitching(true);
    try {
      setLabelLang(lang === 'en' ? 'en' : 'ar');
      await wait(SLOT_MS + 50);
      if (!aliveRef.current) return;

      const rootRect = root.getBoundingClientRect();
      const themeRect = themeEl.getBoundingClientRect();
      const langRect = langEl.getBoundingClientRect();
      const cs = getComputedStyle(toolbar);
      const gap = parseFloat(cs.columnGap) || 8;
      const edge = parseFloat(side === 'right' ? cs.right : cs.left) || 16;
      const goingLeft = side === 'right';
      const themeDx = goingLeft
        ? rootRect.left + edge - themeRect.left
        : rootRect.right - edge - themeRect.right;
      const langDx = goingLeft
        ? rootRect.left + edge + themeRect.width + gap - langRect.left
        : rootRect.right - edge - themeRect.width - gap - langRect.right;
      const dip = themeRect.height + 8;

      const themeAnim = themeEl.animate(
        [
          { transform: 'translate(0px, 0px)', offset: 0, easing: 'ease-out' },
          {
            transform: `translate(0px, ${dip}px)`,
            offset: 0.2,
            easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
          },
          {
            transform: `translate(${themeDx}px, ${dip}px)`,
            offset: 0.8,
            easing: 'ease-in',
          },
          { transform: `translate(${themeDx}px, 0px)`, offset: 1 },
        ],
        { duration: 900, fill: 'forwards' },
      );
      await settle(themeAnim);
      if (!aliveRef.current) return;

      const langAnim = langEl.animate(
        [
          { transform: 'translateX(0px)' },
          { transform: `translateX(${langDx}px)` },
        ],
        {
          duration: 600,
          easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
          fill: 'forwards',
        },
      );
      await settle(langAnim);
      if (!aliveRef.current) return;

      flushSync(() => setSide(goingLeft ? 'left' : 'right'));
      themeAnim.cancel();
      langAnim.cancel();

      await new Promise<void>((resolve) => {
        eraseDoneRef.current = resolve;
        setLangErasing(true);
      });
      if (!aliveRef.current) return;

      setLang(next);
    } finally {
      eraseDoneRef.current = null;
      if (aliveRef.current) {
        setLangErasing(false);
        setSwitching(false);
      }
    }
  };

  const handleErased = () => {
    const done = eraseDoneRef.current;
    if (done) {
      eraseDoneRef.current = null;
      done();
      return;
    }
    onErased();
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
  const [musicOn, setMusicOn] = useState(false);

  useEffect(() => {
    const go = (e: Event) => setTab((e as CustomEvent<TabId>).detail);
    window.addEventListener('codet:goto', go);
    return () => window.removeEventListener('codet:goto', go);
  }, []);
  const boxRef = useRef<HTMLDivElement>(null);
  const tabsScrollRef = useRef<HTMLDivElement>(null);
  const [isNarrow, setIsNarrow] = useState(
    () => window.matchMedia('(max-width: 639px)').matches,
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = () => setIsNarrow(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // يمرّر التبويب النشط لمنتصف الشريط حتى ما ينقص في الجوال
  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      const box = tabsScrollRef.current;
      if (!box) return;
      const index = TABS.findIndex((x) => x.id === tab);
      const buttons = box.querySelectorAll<HTMLElement>('button');
      const el = buttons[index];
      if (!el) return;
      const b = box.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      box.scrollTo({
        left: box.scrollLeft + (r.left - b.left) - (b.width - r.width) / 2,
        behavior: reducedMotion() ? 'auto' : 'smooth',
      });
    }, 120);
    return () => window.clearTimeout(id);
  }, [tab, open, dir]);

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
          '--bg-fade': morphed ? '80vh' : '0px',
          transition: morphed
            ? '--bg-fade 0.6s cubic-bezier(0.2, 0.7, 0.2, 1)'
            : '--bg-fade 0.6s ease-in 0.6s',
          WebkitMaskImage: BG_MASK,
          maskImage: BG_MASK,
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
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[130vh]"
          style={{
            WebkitMaskImage: HEAT_MASK,
            maskImage: HEAT_MASK,
          }}
        >
          <Heatwave
            colors={
              theme === 'dark'
                ? ['#1c2408', '#4d6b12', '#A8D927', '#C6F432', '#F5F5F5']
                : ['#D4D4D8', '#C6F432', '#A8D927', '#6B8E12', '#3F5A08']
            }
            source="bottom"
            speed={musicOn ? 1.8 : 0.8}
            grain={0.15}
          />
        </div>
        <MusicOrb onPlayingChange={setMusicOn} />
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
                className="absolute inset-0 -z-10 bg-surface/60 backdrop-blur-xl backdrop-saturate-150"
              />
              <div className="flex items-center gap-2 border-b border-black/10 p-2 dark:border-white/10">
                <div
                  ref={tabsScrollRef}
                  className="min-w-0 flex-1 overflow-x-auto scroll-smooth scrollbar-none [&::-webkit-scrollbar]:hidden max-sm:[&_button]:gap-1 max-sm:[&_button]:px-2 max-sm:[&_button]:text-[11px] max-sm:[&_svg]:size-3"
                >
                  <div className="w-max min-w-full">
                    <JellyTabs<TabId>
                      items={TABS.map(({ id, Icon, en, ar }) => ({
                        value: id,
                        label: isNarrow
                          ? SHORT_LABELS[id][dir === 'rtl' ? 'ar' : 'en']
                          : dir === 'rtl'
                            ? ar
                            : en,
                        icon: <Icon className="size-4" />,
                      }))}
                      value={tab}
                      onChange={setTab}
                      ariaLabel={t('home.tabs')}
                      dir={dir}
                      chipColor="transparent"
                      activeColor={theme === 'dark' ? '#C6F432' : '#A8D927'}
                      textColor={theme === 'dark' ? '#A1A1AA' : '#71717A'}
                      activeTextColor="#18181B"
                    />
                  </div>
                </div>
                <button
                  onClick={close}
                  aria-label="Close"
                  disabled={closing}
                  className="shrink-0 rounded-lg p-1.5 text-zinc-500 transition hover:bg-black/5 disabled:pointer-events-none disabled:opacity-50 dark:hover:bg-white/10"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              <div className="flex-1 p-4">
                <Suspense fallback={null}>
                  <Active />
                </Suspense>
              </div>
            </div>
          </div>
          <div className="h-[80vh] shrink-0" aria-hidden />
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
      <div
        className={`pointer-events-none absolute inset-x-0 top-[2%] z-10 flex justify-center transition-opacity duration-500 ${
          erasing ? 'opacity-0' : ''
        }`}
        dir="ltr"
      >
        <div
          className={`h-[clamp(110px,20vh,190px)] w-[min(92vw,620px)] ${
            erasing ? 'pointer-events-none' : 'pointer-events-auto'
          }`}
        >
          <TechText
            text="Code T_"
            fontWeight={700}
            fontSize={120}
            reveal="letter"
            intro="type"
            introDuration={1.6}
            specks={12}
            color={theme === 'dark' ? '#F5F5F5' : '#171717'}
            accentColor={theme === 'dark' ? '#C6F432' : '#A8D927'}
          />
        </div>
      </div>
      <div
        ref={toolbarRef}
        dir="ltr"
        className={`absolute top-4 z-20 flex items-center gap-2 ${
          side === 'right' ? 'right-4 flex-row' : 'left-4 flex-row-reverse'
        } ${erasing ? 'pointer-events-none' : ''}`}
      >
        <div
          ref={langRef}
          dir="ltr"
          className={switching ? 'pointer-events-none' : ''}
        >
          <LanguageToggle target={labelLang} onToggle={switchLanguage} />
        </div>
        <div
          ref={themeRef}
          dir="ltr"
          className={switching ? 'pointer-events-none' : ''}
        >
          <ThemeToggle />
        </div>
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
            direction={dir}
            erase={erasing || langErasing}
            onErased={handleErased}
            colors={
              theme === 'dark'
                ? ['#F5F5F5', '#C6F432', '#A1A1AA', '#F5F5F5']
                : ['#171717', '#71717A', '#A8D927', '#171717']
            }
          />
        </SpecularButton>
      </div>
      <div
        className={`absolute inset-x-0 bottom-5 z-10 touch-pan-y select-none transition-opacity duration-500${soft} ${erasing ? 'pointer-events-none opacity-0' : ''}`}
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
