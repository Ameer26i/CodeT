import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { gsap } from 'gsap';
import { ArrowUp, Info, Mic, MicOff, X } from 'lucide-react';
import { useI18n, type Lang } from '../../i18n';
import { useTheme } from '../../theme/ThemeContext';
import { CustomSelect, type SelectOption } from '../ui/CustomSelect';
import { EmptyState, ErrorMessage } from '../feedback/States';
import { Animated } from '../ui/Animated';
import { AiProgress } from '../ui/AiProgress';
import { useSpeech } from '../../hooks/useSpeech';

export interface ChatMessage {
  q: string;
  a?: string[];
  code?: string;
  error?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  loading: boolean;
  error?: string;
  items: string[];
  outLang: Lang;
  onOutLang: (l: Lang) => void;
  chat: ChatMessage[];
  asking: boolean;
  onAsk: (question: string) => void;
}

const WIDTH = 'clamp(320px, 36vw, 460px)';

const LANG_OPTIONS: readonly SelectOption<Lang>[] = [
  { value: 'en', label: 'English' },
  { value: 'ar', label: 'العربية' },
];

// كل نصوص الدروير تتبع لغة الشرح المختارة
const STR = {
  en: {
    title: 'Explanation',
    explainIn: 'Explain in',
    close: 'Close',
    empty: 'Nothing to explain yet.',
    placeholder: 'Ask something about your code…',
    send: 'Send',
    startMic: 'Speak your question',
    stopMic: 'Stop listening',
    thinking: 'Thinking…',
    thought: 'Thought for',
    explainSteps: [
      'Reading your code',
      'Analyzing the logic',
      'Writing the explanation',
    ],
    askSteps: [
      'Reading your question',
      'Analyzing the code',
      'Writing the answer',
    ],
  },
  ar: {
    title: 'الشرح',
    explainIn: 'اشرح بـ',
    close: 'إغلاق',
    empty: 'ماكو شي للشرح لحد الآن.',
    placeholder: 'اسأل عن شي بالكود…',
    send: 'إرسال',
    startMic: 'اسأل بصوتك',
    stopMic: 'إيقاف الاستماع',
    thinking: 'يفكر…',
    thought: 'فكّر لمدة',
    explainSteps: ['قراءة الكود', 'تحليل المنطق', 'كتابة الشرح'],
    askSteps: ['قراءة سؤالك', 'تحليل الكود', 'كتابة الجواب'],
  },
} as const;

export function ExplainDrawer({
  open,
  onClose,
  loading,
  error,
  items,
  outLang,
  onOutLang,
  chat,
  asking,
  onAsk,
}: Props) {
  const { dir } = useI18n();
  const { theme } = useTheme();
  const s = outLang === 'ar' ? STR.ar : STR.en;
  const panelDir = outLang === 'ar' ? 'rtl' : 'ltr';
  const side = dir === 'rtl' ? 'left' : 'right';
  const off = side === 'right' ? 100 : -100;
  const pos = side === 'right' ? 'right-0' : 'left-0';
  const layerColors =
    theme === 'dark' ? ['#303136', '#C6F432'] : ['#D4D4D8', '#A8D927'];

  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  const tlRef = useRef<gsap.core.Animation | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const prevLoading = useRef(loading);
  const prevChatLen = useRef(chat.length);
  const [draft, setDraft] = useState('');
  const [spoken, setSpoken] = useState<string | null>(null);
  const speech = useSpeech(outLang === 'ar' ? 'ar-IQ' : 'en-US', (text) =>
    setSpoken((s) => (s ? `${s} ${text}` : text)),
  );

  const getLayers = () =>
    gsap.utils.toArray<HTMLElement>('.sp-layer', wrapRef.current);

  // الوضع الابتدائي: كلشي برا الشاشة ومخفي
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const isOpen = openRef.current;
    gsap.set([...getLayers(), panel], { xPercent: isOpen ? 0 : off });
    gsap.set(panel, { visibility: isOpen ? 'visible' : 'hidden' });
  }, [off]);

  // فتح / غلق
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const layers = getLayers();
    tlRef.current?.kill();

    if (open) {
      gsap.set(panel, { visibility: 'visible' });
      const els = Array.from(contentRef.current?.children ?? []);
      gsap.set(els, { y: 30, opacity: 0 });

      const tl = gsap.timeline();
      layers.forEach((l, i) =>
        tl.to(l, { xPercent: 0, duration: 0.5, ease: 'power4.out' }, i * 0.07),
      );
      const t0 = layers.length * 0.07 + 0.08;
      tl.to(panel, { xPercent: 0, duration: 0.65, ease: 'power4.out' }, t0);
      tl.to(
        els,
        { y: 0, opacity: 1, duration: 0.7, ease: 'power3.out', stagger: 0.09 },
        t0 + 0.15,
      );
      tlRef.current = tl;
    } else {
      tlRef.current = gsap.to([...layers, panel], {
        xPercent: off,
        duration: 0.32,
        ease: 'power3.in',
        overwrite: 'auto',
        onComplete: () => {
          gsap.set(panel, { visibility: 'hidden' });
        },
      });
    }
  }, [open, off]);

  // لما يخلص الـ loading (مثلاً بعد تبديل لغة الشرح) العناصر الجديدة تطلع بستاغر
  useEffect(() => {
    const was = prevLoading.current;
    prevLoading.current = loading;
    if (!open || !was || loading) return;
    const els = Array.from(contentRef.current?.children ?? []);
    gsap.fromTo(
      els,
      { y: 20, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.5, ease: 'power3.out', stagger: 0.08 },
    );
  }, [loading, open]);

  // رسالة جديدة بالمحادثة: انميشن + سكرول لتحت
  useEffect(() => {
    if (chat.length > prevChatLen.current) {
      const el = chatRef.current?.lastElementChild;
      if (el) {
        gsap.fromTo(
          el,
          { y: 16, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.4, ease: 'power3.out' },
        );
      }
    }
    prevChatLen.current = chat.length;
    const box = scrollRef.current;
    box?.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
  }, [chat]);

  useEffect(() => {
    if (!open) speech.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Escape يسكّر الدروير (إذا قائمة اللغة مفتوحة يسكّر القائمة بس)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[role="listbox"]')) return;
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = draft.trim();
    if (!q || asking) return;
    onAsk(q);
    setDraft('');
  };

  return createPortal(
    <div
      ref={wrapRef}
      className="pointer-events-none fixed inset-0 z-10020 overflow-hidden"
    >
      {layerColors.map((c, i) => (
        <div
          key={i}
          aria-hidden
          className={`sp-layer absolute top-0 ${pos} h-full`}
          style={{ width: WIDTH, background: c }}
        />
      ))}

      <aside
        ref={panelRef}
        role="dialog"
        aria-label={s.title}
        inert={!open}
        dir={panelDir}
        className={`absolute top-0 ${pos} flex h-full flex-col border-line bg-page text-fg ${
          side === 'right' ? 'border-l' : 'border-r'
        } ${open ? 'pointer-events-auto' : 'pointer-events-none'}`}
        style={{ width: WIDTH }}
      >
        {/* الهيدر */}
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold">{s.title}</h2>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted">{s.explainIn}</span>
            <CustomSelect<Lang>
              value={outLang}
              options={LANG_OPTIONS}
              onChange={onOutLang}
              ariaLabel={s.explainIn}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label={s.close}
              className="rounded-lg p-1.5 text-muted transition hover:bg-line hover:text-fg"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </div>

        {/* الشرح + المحادثة */}
        <div
          ref={scrollRef}
          data-lenis-prevent
          className="flex-1 overflow-y-auto overscroll-contain p-4"
        >
          {/* كل child مباشر هنا ياخذ stagger */}
          <div ref={contentRef} className="flex flex-col gap-3">
            {error ? (
              <ErrorMessage message={error} />
            ) : loading ? (
              <div className="rounded-xl border border-line bg-surface px-4 py-3">
                <AiProgress
                  loading
                  steps={[...s.explainSteps]}
                  label={s.thinking}
                  doneLabel={s.thought}
                />
              </div>
            ) : items.length > 0 ? (
              items.map((text, i) => (
                <div
                  key={i}
                  className="flex gap-2 rounded-xl border border-line bg-surface p-4 text-sm leading-6"
                >
                  <Info
                    className="mt-1 size-4 shrink-0 text-muted"
                    aria-hidden
                  />
                  <Animated text={text} speed={12} />
                </div>
              ))
            ) : (
              <EmptyState title={s.empty} />
            )}
          </div>

          {chat.length > 0 && (
            <div
              ref={chatRef}
              className="mt-5 flex flex-col gap-4 border-t border-line pt-4"
            >
              {chat.map((m, i) => (
                <div key={i} className="flex flex-col gap-2">
                  <div className="max-w-[85%] self-end whitespace-pre-wrap wrap-break-word rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-sm leading-6">
                    {m.q}
                  </div>
                  {m.error ? (
                    <ErrorMessage message={m.error} />
                  ) : m.a !== undefined ? (
                    <div className="rounded-xl border border-line bg-surface p-4 text-sm leading-6">
                      {m.a.map((p, j) => (
                        <Animated
                          as="p"
                          key={j}
                          text={p}
                          speed={10}
                          className={j ? 'mt-2' : ''}
                        />
                      ))}
                      {m.code && (
                        <pre
                          dir="ltr"
                          className="mt-2 overflow-x-auto rounded-lg border border-line bg-page p-3 font-mono text-xs leading-5"
                        >
                          <Animated text={m.code} speed={6} dir="ltr" />
                        </pre>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-line bg-surface px-4 py-3">
                      <AiProgress
                        loading
                        steps={[...s.askSteps]}
                        label={s.thinking}
                        doneLabel={s.thought}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* مربع السؤال */}
        <form
          onSubmit={submit}
          className="flex items-center gap-2 border-t border-line p-3"
        >
          {spoken ? (
            <div
              dir={panelDir}
              className="flex min-h-9 min-w-0 flex-1 items-center rounded-lg border border-accent bg-surface px-3 py-2 text-sm"
            >
              {draft && (
                <span className="whitespace-pre-wrap">{draft}&nbsp;</span>
              )}
              <Animated
                text={spoken}
                speed={45}
                dir={panelDir}
                onDone={() => {
                  window.setTimeout(() => {
                    setDraft((d) => (d ? `${d} ${spoken}` : spoken));
                    setSpoken(null);
                  }, 700);
                }}
              />
            </div>
          ) : (
            <input
              name="explain-question"
              autoComplete="off"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={2000}
              dir="auto"
              placeholder={s.placeholder}
              className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none transition focus:border-accent"
            />
          )}
          {speech.supported && (
            <button
              type="button"
              onClick={speech.listening ? speech.stop : speech.start}
              aria-label={speech.listening ? s.stopMic : s.startMic}
              aria-pressed={speech.listening}
              className={`grid size-9 shrink-0 place-items-center rounded-lg border transition ${
                speech.listening
                  ? 'animate-pulse border-danger bg-danger/10 text-danger'
                  : 'border-line text-muted hover:bg-line hover:text-fg'
              }`}
            >
              {speech.listening ? (
                <MicOff className="size-4" aria-hidden />
              ) : (
                <Mic className="size-4" aria-hidden />
              )}
            </button>
          )}
          <button
            type="submit"
            aria-label={s.send}
            disabled={!draft.trim() || asking}
            className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-fg transition hover:opacity-90 disabled:opacity-50"
          >
            <ArrowUp className="size-4" aria-hidden />
          </button>
        </form>
      </aside>
    </div>,
    document.body,
  );
}
