import { type ComponentType, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Code2, Languages, Sparkles, X } from "lucide-react";
import { useI18n } from "../i18n";
import { useTheme } from "../theme/ThemeContext";
import EditorPage from "./EditorPage";
import TranslatorPage from "./TranslatorPage";
import GeneratorPage from "./GeneratorPage";
import GradientASCII from "../components/effects/GradientASCII";
import { LOGO_LANGUAGES } from "../data/logoLanguages";
import LogoLoop from "../components/ui/LogoLoop";
import { LanguageToggle } from "../components/ui/LanguageToggle";
import { ThemeToggle } from "../components/ui/ThemeToggle";
import SpecularButton from "../components/ui/SpecularButton";
import { TypewriterGradient } from "../components/ui/TypewriterGradient";

// Neutral ramp that ends in the accent, so the lime stays a small highlight (60-30-10).
const DARK_COLORS = ["#303136", "#A1A1AA", "#F5F5F5", "#C6F432"];
const LIGHT_COLORS = ["#D4D4D8", "#A1A1AA", "#71717A", "#A8D927"];

type TabId = "code" | "translator" | "generator";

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
    id: "code",
    Page: EditorPage,
    Icon: Code2,
    en: "Code",
    ar: "كود",
  },
  {
    id: "translator",
    Page: TranslatorPage,
    Icon: Languages,
    en: "Code Translator",
    ar: "مترجم الأكواد",
  },
  {
    id: "generator",
    Page: GeneratorPage,
    Icon: Sparkles,
    en: "Code Generator",
    ar: "مولّد الأكواد",
  },
] as const;

export default function HomePage() {
  const { t, dir } = useI18n();
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  const [morphed, setMorphed] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [closing, setClosing] = useState(false);
  const btnWrapRef = useRef<HTMLDivElement>(null);
  const btnRectRef = useRef<DOMRect | null>(null);
  const boxAnimationRef = useRef<Animation | null>(null);
  const contentAnimationsRef = useRef<Animation[]>([]);
  const cancelScrollRef = useRef<(() => void) | null>(null);

  const start = () => {
    if (erasing) return;
    setErasing(true);
    setMorphed(true);
  };

  const onErased = () => {
    btnRectRef.current = btnWrapRef.current?.getBoundingClientRect() ?? null;
    setOpen(true);
  };

  const finishClose = () => {
    setOpen(false);
    setMorphed(false);
    setErasing(false);
    setClosing(false);
    btnRectRef.current = null;
  };

  const close = () => {
    if (closing) return;

    const boxAnimation = boxAnimationRef.current;
    if (!boxAnimation || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      window.scrollTo(0, 0);
      finishClose();
      return;
    }

    setClosing(true);
    cancelScrollRef.current?.();
    const animations = [boxAnimation, ...contentAnimationsRef.current];
    const currentTime = boxAnimation.currentTime;
    const duration = typeof currentTime === "number" ? Math.max(0, currentTime) : 900;
    animations.forEach((animation) => animation.reverse());

    const scrollFrom = window.scrollY;
    const startTime = performance.now();
    const scrollBack = (now: number) => {
      const progress = duration ? Math.min(1, (now - startTime) / duration) : 1;
      const eased = 1 - Math.pow(1 - progress, 4);
      window.scrollTo(0, scrollFrom * (1 - eased));
      if (progress < 1) requestAnimationFrame(scrollBack);
    };
    if (scrollFrom && duration) requestAnimationFrame(scrollBack);
    else window.scrollTo(0, 0);

    void Promise.all(animations.map((animation) => animation.finished)).then(finishClose);
  };
  const [tab, setTab] = useState<TabId>("code");
  const boxRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    boxAnimationRef.current = null;
    contentAnimationsRef.current = [];
    if (!open) return;
    const el = boxRef.current;
    const from = btnRectRef.current;
    if (!el || !from) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof el.animate !== "function") return;

    const to = el.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const insetY = Math.max(0, (to.height - from.height) / 2);
    const insetX = Math.max(0, (to.width - from.width) / 2);
    const duration = 900;
    const easing = "cubic-bezier(0.22, 1, 0.36, 1)";

    boxAnimationRef.current = el.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px)`,
          clipPath: `inset(${insetY}px ${insetX}px round 14px)`,
        },
        { transform: "translate(0, 0)", clipPath: "inset(0px 0px round 12px)" },
      ],
      { duration, easing, fill: "backwards" },
    );

    contentAnimationsRef.current = Array.from(el.children).map((child) =>
      child.animate(
        [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }],
        { duration, easing: "ease-out", fill: "backwards" },
      ),
    );
  }, [open]);

  useEffect(() => {
    if (!open) {
      window.scrollTo(0, 0);
      return;
    }
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    let raf = 0;
    const cancel = () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(wait);
    };
    cancelScrollRef.current = cancel;
    const wait = window.setTimeout(() => {
      const el = boxRef.current;
      if (!el) return;
      const from = window.scrollY;
      const to = Math.max(
        0,
        el.getBoundingClientRect().top + from - window.innerHeight * 0.08,
      );
      const duration = reduce ? 0 : 1500;
      const t0 = performance.now();
      const ease = (p: number) =>
        p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      const step = (now: number) => {
        const p = duration ? Math.min(1, (now - t0) / duration) : 1;
        window.scrollTo(0, from + (to - from) * ease(p));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, 800);
    window.addEventListener("wheel", cancel, { passive: true });
    window.addEventListener("touchstart", cancel, { passive: true });
    return () => {
      window.clearTimeout(wait);
      cancel();
      if (cancelScrollRef.current === cancel) cancelScrollRef.current = null;
      window.removeEventListener("wheel", cancel);
      window.removeEventListener("touchstart", cancel);
    };
  }, [open]);

  const background = (
    <div
      className={`pointer-events-none absolute ${open ? "inset-x-0 top-0 h-dvh" : "inset-0"}`}
      aria-hidden
    >
      <GradientASCII
        colors={theme === "dark" ? DARK_COLORS : LIGHT_COLORS}
        lightMode={theme === "light"}
        shape="eclipse"
        {...({ morphed, morphSeconds: 1.6 } as object)}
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
      <div className="relative flex min-h-112 flex-1 justify-center overflow-hidden">
        {background}
        <div className="relative z-10 flex w-full max-w-6xl flex-col p-4">
          <div className="h-[60vh] shrink-0" aria-hidden />
          <div
            ref={boxRef}
            className="flex flex-1 flex-col overflow-hidden rounded-xl border border-black/10 bg-surface/95 backdrop-blur-sm dark:border-white/10"
          >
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
                    "inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition " +
                    (tab === id
                      ? "bg-accent text-accent-fg"
                      : "text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10")
                  }
                >
                  <Icon className="size-4" aria-hidden />
                  {dir === "rtl" ? ar : en}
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
    );
  }

  return (
    <div className="relative flex min-h-112 flex-1 items-center justify-center overflow-hidden">
      {background}
      <h1 className="sr-only">Code Translator</h1>
      <div
        className={`absolute inset-e-4 top-4 z-20 flex items-center gap-2 transition-opacity duration-500 ${morphed ? "pointer-events-none opacity-0" : ""}`}
      >
        <LanguageToggle />
        <ThemeToggle />
      </div>
      <div
        ref={btnWrapRef}
        className={`relative z-10 ${erasing ? "pointer-events-none" : ""}`}
      >
        <SpecularButton
          onClick={start}
          size="lg"
          className="relative"
          textColor={theme === "dark" ? "#F5F5F5" : "#171717"}
          lineColor={theme === "dark" ? "#C6F432" : "#A8D927"}
          baseColor={theme === "dark" ? "#525252" : "#D4D4D8"}
        >
          <TypewriterGradient
            text={t("home.cta")}
            erase={erasing}
            onErased={onErased}
            colors={
              theme === "dark"
                ? ["#F5F5F5", "#C6F432", "#A1A1AA", "#F5F5F5"]
                : ["#171717", "#71717A", "#A8D927", "#171717"]
            }
          />
        </SpecularButton>
      </div>
      <div
        className={`absolute inset-x-0 bottom-5 z-10 transition-opacity duration-500 ${morphed ? "pointer-events-none opacity-0" : ""}`}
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
          ariaLabel={t("home.cta")}
        />
      </div>
    </div>
  );
}
