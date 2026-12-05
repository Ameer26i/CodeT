import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlignLeft, ArrowLeftRight, Play, Wrench, Zap } from 'lucide-react';
import { setHandoff } from '../utils/runHandoff';
import { translateKey, useI18n } from '../i18n';
import { getLang, isLangId, type LangId } from '../data/languages';
import { detectLangSmart } from '../utils/detectLang';
import { canFormat, formatCode } from '../utils/formatCode';
import { simpleTranslate } from '../utils/simpleTranslate';
import { useServiceAction, type Status } from '../hooks/useServiceAction';
import { useSourceActions } from '../hooks/useSourceActions';
import { LanguageSelector } from '../components/language/LanguageSelector';
import { CodePanel } from '../components/editor/CodePanel';
import { ResultPanel } from '../components/editor/ResultPanel';
import { ExplanationPanel } from '../components/editor/ExplanationPanel';
import type { ToolbarAction } from '../components/editor/EditorToolbar';
import { EmptyState, ErrorMessage } from '../components/feedback/States';
import { TranslateButton } from '../components/ui/TranslateButton';
import { PageHeader } from '../components/ui/PageHeader';
import { AnimatedCode } from '../components/ui/AnimatedCode';
import { usePersistedState } from '../hooks/usePersistedState';

type Tab = 'explanation' | 'warnings' | 'status' | 'compare';
const TABS: {
  id: Tab;
  key: 'tr.explanation' | 'tr.warnings' | 'tr.status' | 'tr.compare';
}[] = [
  { id: 'explanation', key: 'tr.explanation' },
  { id: 'warnings', key: 'tr.warnings' },
  { id: 'status', key: 'tr.status' },
  { id: 'compare', key: 'tr.compare' },
];
const STATUS_KEY: Record<
  Status,
  'st.idle' | 'st.loading' | 'st.done' | 'st.error'
> = {
  idle: 'st.idle',
  loading: 'st.loading',
  done: 'st.done',
  error: 'st.error',
};
const countLines = (value: string) =>
  value ? value.replace(/\n$/, '').split('\n').length : 0;

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium">{children}</dd>
    </div>
  );
}

export default function TranslatorPage() {
  const { t, lang: uiLang } = useI18n();
  const L = (en: string, ar: string) => (uiLang === 'ar' ? ar : en);

  const [from, setFrom] = usePersistedState<LangId>('tr.from', 'python');
  const [to, setTo] = usePersistedState<LangId>('tr.to', 'javascript');
  const [source, setSource] = usePersistedState('tr.source', '');
  const [tab, setTab] = useState<Tab>('explanation');
  const { status, result, error, run, reset } = useServiceAction();

  /* ---------- the source and target languages can never be the same ---------- */
  useEffect(() => {
    if (from === to) setTo(from === 'javascript' ? 'python' : 'javascript');
  }, [from, to]);

  /* ---------- auto-detect: suggest, never switch silently ---------- */
  const [auto, setAuto] = useState(true); // false once the user picks the source language by hand
  const [suggest, setSuggest] = useState<LangId | null>(null);
  const [unsupportedLang, setUnsupportedLang] = useState<string | null>(null);
  const dismissed = useRef<LangId | null>(null);
  const deferred = useDeferredValue(source);

  useEffect(() => {
    if (!auto) {
      setSuggest(null);
      setUnsupportedLang(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void detectLangSmart(deferred).then((detected) => {
        if (cancelled) return;
        if (detected && !isLangId(detected)) {
          setSuggest(null);
          setUnsupportedLang(detected);
          return;
        }
        setUnsupportedLang(null);
        if (detected && dismissed.current && detected !== dismissed.current)
          dismissed.current = null;
        setSuggest(
          detected && detected !== from && detected !== dismissed.current
            ? detected
            : null,
        );
      });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [deferred, from, auto]);

  const acceptSuggestion = () => {
    if (suggest) {
      setFrom(suggest);
      if (suggest === to)
        setTo(suggest === 'javascript' ? 'python' : 'javascript');
      setSuggest(null);
    }
  };
  const keepCurrent = () => {
    dismissed.current = suggest;
    setSuggest(null);
  };
  const pickFrom = (l: LangId) => {
    setFrom(l);
    if (l === to) setTo(l === 'javascript' ? 'python' : 'javascript');
    setAuto(false);
    setSuggest(null);
    setUnsupportedLang(null);
  };

  /* ---------- Prettier ---------- */
  const [prettierOn, setPrettierOn] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const format = async (
    src: string,
    l: LangId,
    silent: boolean,
  ): Promise<string | null> => {
    if (!canFormat(l)) {
      if (!silent) setNotice(t('ed.fmtUnsupported'));
      return null;
    }
    try {
      const out = await formatCode(src, l);
      setNotice(null);
      return out;
    } catch (e) {
      if (!silent) console.warn('format failed:', e);
      if (!silent) setNotice(t('ed.fmtError'));
      return null;
    }
  };

  const togglePrettier = async () => {
    const next = !prettierOn;
    setPrettierOn(next);
    setNotice(null);
    if (next && source.trim()) {
      const out = await format(source, from, false);
      if (out !== null) setSource(out);
    }
  };

  useEffect(() => {
    if (!prettierOn || !source.trim()) return;
    let cancelled = false;
    const id = setTimeout(async () => {
      const out = await format(source, from, true);
      if (!cancelled && out !== null && out !== source) setSource(out);
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, from, prettierOn]);

  /* ---------- Fixer ---------- */
  const fixer = useServiceAction();
  const applyFix = () => {
    if (fixer.result) {
      setSource(fixer.result.code);
      fixer.reset();
    }
  };

  /* ---------- Instant local converter (no AI) for small, simple code ---------- */
  const [smart, setSmart] = useState(true);
  const [aiFor, setAiFor] = useState<string | null>(null); // input the AI was asked about
  const local = useMemo(
    () => (smart ? simpleTranslate(deferred, from, to) : null),
    [smart, deferred, from, to],
  );
  const key = `${from}|${to}|${source}`;
  const aiFresh = !!result && aiFor === key;

  const [typing, setTyping] = useState(false);
  const [revealEnd, setRevealEnd] = useState(false); // المحرر يفتح على آخر الكود بعد الأنميشن
  useEffect(() => {
    setTyping(aiFresh && !!result?.code);
    setRevealEnd(false);
  }, [aiFresh, result?.code]);
  const usingLocal = !!local && !aiFresh;
  const translated = usingLocal ? local.code : (result?.code ?? '');
  const shownStatus: Status =
    status === 'loading' ? 'loading' : usingLocal ? 'done' : status;

  const localNotes = [
    L(
      'Converted instantly with built-in rules, without AI. This works for small, simple code only.',
      'تم التحويل فورياً بقواعد داخلية بدون ذكاء اصطناعي. يشتغل للأكواد الصغيرة والبسيطة بس.',
    ),
    ...(local?.notes ?? []).map((n) => L(n.en, n.ar)),
  ];
  const localWarnings = [
    L(
      'Rule-based result: review it. Turn off "Instant" to get the AI version.',
      'نتيجة قائمة على قواعد: راجعها. طفّي زر "فوري" حتى تحصل على نسخة الذكاء الاصطناعي.',
    ),
  ];

  /* ---------- actions ---------- */
  const clear = () => {
    setSource('');
    setAuto(true);
    setSuggest(null);
    setUnsupportedLang(null);
    dismissed.current = null;
    setNotice(null);
    setAiFor(null);
    reset();
    fixer.reset();
  };
  const swap = () => {
    setFrom(to);
    setTo(from);
    if (translated) setSource(translated);
    setAiFor(null);
    reset();
    fixer.reset();
  };
  const sourceActions = useSourceActions({
    value: source,
    lang: from,
    onChange: setSource,
    onClear: clear,
  });
  const submit = async () => {
    const detected = auto ? await detectLangSmart(source) : null;
    if (detected && !isLangId(detected)) {
      setNotice(
        t('ed.unsupportedLanguage').replace(
          '{language}',
          detected.toUpperCase(),
        ),
      );
      return;
    }
    setAiFor(key);
    void run({ action: 'translate', code: source, from, to });
  };

  const runResult = () => {
    setHandoff({ code: translated, lang: to });
    window.dispatchEvent(new CustomEvent('codet:goto', { detail: 'code' }));
  };

  const empty = !source.trim();
  const tools: ToolbarAction[] = [
    {
      key: 'prettier',
      label: t('ed.format'),
      icon: AlignLeft,
      onClick: () => void togglePrettier(),
      active: prettierOn,
      disabled: empty && !prettierOn,
    },
    {
      key: 'fix',
      label: fixer.status === 'loading' ? t('ed.fixing') : t('ed.fix'),
      icon: Wrench,
      onClick: () => void fixer.run({ action: 'fix', code: source, from }),
      disabled: empty || fixer.status === 'loading',
    },
    {
      key: 'instant',
      label: L('Instant', 'فوري'),
      icon: Zap,
      onClick: () => setSmart((v) => !v),
      active: smart,
    },
  ];

  const pre = (title: string, value: string) => (
    <div>
      <h3 className="mb-1 text-xs font-semibold text-muted">
        {title} · {countLines(value)} {t('tr.lines')}
      </h3>
      <pre
        dir="ltr"
        className="max-h-72 overflow-auto rounded-lg border border-line bg-page p-3 font-mono text-xs leading-5"
      >
        {value}
      </pre>
    </div>
  );

  return (
    <>
      <PageHeader title={t('tr.title')} desc={t('tr.desc')} />
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
        <LanguageSelector
          label={t('lbl.source')}
          value={from}
          onChange={pickFrom}
        />
        {auto ? (
          <span className="rounded-md bg-line px-2 py-1 text-xs text-muted">
            {t('ed.auto')}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setAuto(true)}
            className="rounded-md px-2 py-1 text-xs font-medium text-muted transition hover:bg-line hover:text-fg"
          >
            {t('ed.useAuto')}
          </button>
        )}
        {suggest && (
          <div
            role="status"
            className="flex max-w-full flex-wrap items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-sm"
          >
            <span>
              {t('ed.looksLike')}{' '}
              <strong dir="ltr">{getLang(suggest).label}</strong>.{' '}
              {t('ed.switchQ')}
            </span>
            <button
              type="button"
              onClick={acceptSuggestion}
              className="rounded-md bg-accent px-2 py-1 text-xs font-medium text-accent-fg transition hover:opacity-90"
            >
              {t('ed.switch')}
            </button>
            <button
              type="button"
              onClick={keepCurrent}
              className="rounded-md px-2 py-1 text-xs font-medium text-muted transition hover:bg-line hover:text-fg"
            >
              {t('ed.keep')}
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={swap}
          aria-label={t('a.swap')}
          title={t('a.swap')}
          className="grid size-9 place-items-center rounded-lg border border-line text-muted transition hover:bg-page hover:text-fg"
        >
          <ArrowLeftRight className="size-4" aria-hidden />
        </button>
        <LanguageSelector
          label={t('lbl.target')}
          value={to}
          onChange={(l) => {
            if (l !== from) setTo(l); // can't pick the same language as the source
          }}
        />
        {usingLocal && (
          <span
            role="status"
            className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-xs font-medium"
          >
            <Zap className="size-3.5" aria-hidden />
            {L('Instant · no AI', 'فوري · بدون ذكاء اصطناعي')}
          </span>
        )}
        <div className="flex w-full items-center gap-2 sm:ms-auto sm:w-auto">
          {translated && (
            <button
              type="button"
              onClick={runResult}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-medium transition hover:bg-page"
            >
              <Play className="size-4" aria-hidden />
              {L('Run result', 'تشغيل النتيجة')}
            </button>
          )}
          <TranslateButton
            label={t('a.translate')}
            loadingLabel={t('a.translating')}
            loading={status === 'loading'}
            disabled={empty || usingLocal}
            onClick={submit}
          />
        </div>
        {unsupportedLang && (
          <div
            role="status"
            className="w-full rounded-lg border border-warning/40 bg-warning/10 px-3 py-1.5 text-sm"
          >
            {t('ed.unsupportedLanguage').replace(
              '{language}',
              unsupportedLang.toUpperCase(),
            )}
          </div>
        )}
      </div>

      {notice && (
        <div className="mb-4">
          <ErrorMessage message={notice} />
        </div>
      )}
      {(status === 'error' || fixer.status === 'error') && !usingLocal && (
        <div className="mb-4">
          <ErrorMessage message={fixer.error ?? error ?? t('err.service')} />
        </div>
      )}
      {fixer.status === 'error' && usingLocal && (
        <div className="mb-4">
          <ErrorMessage message={fixer.error ?? t('err.service')} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <CodePanel
          title={t('lbl.sourceCode')}
          lang={from}
          value={source}
          onChange={setSource}
          actions={[...tools, ...sourceActions]}
        />
        {typing ? (
          <AnimatedCode
            code={translated}
            language={to}
            className="h-130"
            onDone={() => {
              setRevealEnd(true);
              setTyping(false);
            }}
          />
        ) : (
          <ResultPanel
            title={t('lbl.translated')}
            lang={to}
            value={translated}
            filename="translated"
            emptyTitle={t('tr.empty')}
            emptyBody={t('tr.emptyBody')}
            autoScrollToEnd={revealEnd}
          />
        )}
      </div>

      {fixer.result && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <ExplanationPanel
            title={t('fx.report')}
            tone="warn"
            items={fixer.result.notes.map((message) =>
              translateKey(uiLang, message),
            )}
            empty={{ title: t('fx.empty') }}
          />
          <div className="flex flex-col gap-3">
            <ResultPanel
              title={t('lbl.corrected')}
              lang={from}
              value={fixer.result.code}
              filename="corrected"
              emptyTitle={t('fx.empty')}
              height="240px"
            />
            <button
              type="button"
              onClick={applyFix}
              className="self-start rounded-lg bg-line px-3 py-2 text-sm font-medium transition hover:opacity-80"
            >
              {t('ed.apply')}
            </button>
          </div>
        </div>
      )}

      <div className="mt-4">
        <div
          role="tablist"
          className="mb-3 flex gap-1 overflow-x-auto border-b border-line"
        >
          {TABS.map(({ id, key: k }) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm transition ${
                tab === id
                  ? 'border-accent font-semibold text-fg'
                  : 'border-transparent font-medium text-muted hover:text-fg'
              }`}
            >
              {t(k)}
            </button>
          ))}
        </div>
        <div role="tabpanel">
          {tab === 'explanation' && (
            <ExplanationPanel
              items={
                usingLocal
                  ? localNotes
                  : (result?.notes ?? []).map((message) =>
                      translateKey(uiLang, message),
                    )
              }
              empty={{ title: t('tr.empty'), body: t('tr.emptyBody') }}
            />
          )}
          {tab === 'warnings' && (
            <ExplanationPanel
              tone="warn"
              items={
                usingLocal
                  ? localWarnings
                  : (result?.warnings ?? []).map((message) =>
                      translateKey(uiLang, message),
                    )
              }
              empty={{ title: t('tr.noWarnings') }}
            />
          )}
          {tab === 'status' && (
            <section
              aria-live="polite"
              className="rounded-xl border border-line bg-surface p-4 text-sm"
            >
              <dl className="grid gap-4 sm:grid-cols-3">
                <Stat label={t('tr.status')}>{t(STATUS_KEY[shownStatus])}</Stat>
                <Stat label={`${t('lbl.source')} / ${t('lbl.target')}`}>
                  <span dir="ltr">
                    {getLang(from).label} → {getLang(to).label}
                  </span>
                </Stat>
                <Stat label={t('ai.badge')}>
                  {usingLocal
                    ? L(
                        'Local rules (no AI)',
                        'قواعد محلية (بدون ذكاء اصطناعي)',
                      )
                    : t('ai.note')}
                </Stat>
              </dl>
            </section>
          )}
          {tab === 'compare' &&
            (translated ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {pre(t('lbl.sourceCode'), source)}
                {pre(t('lbl.translated'), translated)}
              </div>
            ) : (
              <section className="rounded-xl border border-line bg-surface">
                <EmptyState title={t('tr.empty')} body={t('tr.emptyBody')} />
              </section>
            ))}
        </div>
      </div>
    </>
  );
}
