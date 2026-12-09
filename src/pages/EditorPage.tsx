import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  AlertCircle,
  AlignLeft,
  Clock,
  Lightbulb,
  Play,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  formatDuration,
  parseErrorLocations,
} from '../utils/parseErrorLocations';
import { translateKey, useI18n, type Lang } from '../i18n';
import { getLang, isLangId, type LangId } from '../data/languages';
import { detectLangSmart } from '../utils/detectLang';
import { clearHandoff, peekHandoff } from '../utils/runHandoff';
import { canFormat, formatCode } from '../utils/formatCode';
import { runAnyCode, type RunIO } from '../utils/runCode';
import {
  analyzeCode,
  applySuggestion,
  getExecutionSuggestion,
  getSuggestions,
  getTips,
  type Issue,
  type Suggestion,
  type UiLang,
} from '../utils/analyzeCode';
import { useServiceAction } from '../hooks/useServiceAction';
import { useSourceActions } from '../hooks/useSourceActions';
import { LanguageSelector } from '../components/language/LanguageSelector';
import { CodePanel } from '../components/editor/CodePanel';
import { ResultPanel } from '../components/editor/ResultPanel';
import { ExplanationPanel } from '../components/editor/ExplanationPanel';
import {
  ExplainDrawer,
  type ChatMessage,
} from '../components/editor/ExplainDrawer';
import { HtmlPreviewPanel } from '../components/editor/HtmlPreviewPanel';
import { SuggestionsPanel } from '../components/editor/SuggestionsPanel';
import type { ToolbarAction } from '../components/editor/EditorToolbar';
import { ErrorMessage } from '../components/feedback/States';
import { PageHeader } from '../components/ui/PageHeader';
import { usePersistedState } from '../hooks/usePersistedState';

export default function EditorPage() {
  const { t, lang: uiLang, dir } = useI18n();
  const ui: UiLang = uiLang === 'ar' ? 'ar' : 'en';
  const ar = ui === 'ar';
  const [handoff] = useState(peekHandoff); // code sent from the translator page
  const [code, setCode] = usePersistedState('code.source', '', handoff?.code);
  const [lang, setLang] = usePersistedState<LangId>(
    'code.lang',
    'python',
    handoff?.lang,
  );
  const [auto, setAuto] = useState(!handoff); // false once the user picks a language by hand
  useEffect(() => {
    clearHandoff();
  }, []);
  const [suggest, setSuggest] = useState<LangId | null>(null); // detected language waiting for the user's answer
  const [unsupportedLang, setUnsupportedLang] = useState<string | null>(null);
  const dismissed = useRef<LangId | null>(null); // language the user chose to "keep" against

  /* ---------- auto-detect: follow the suggestion on run unless dismissed ---------- */
  const deferred = useDeferredValue(code);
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
          detected && detected !== lang && detected !== dismissed.current
            ? detected
            : null,
        );
      });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [deferred, lang, auto]);

  const acceptSuggestion = () => {
    if (suggest) {
      setLang(suggest);
      setSuggest(null);
    }
  };
  const keepCurrent = () => {
    dismissed.current = suggest;
    setSuggest(null);
  };
  const pickLanguage = (l: LangId) => {
    setLang(l);
    setAuto(false);
    setSuggest(null);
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
    if (next && code.trim()) {
      const out = await format(code, lang, false);
      if (out !== null) setCode(out);
    }
  };

  useEffect(() => {
    if (!prettierOn || !code.trim()) return;
    let cancelled = false;
    const id = setTimeout(async () => {
      const out = await format(code, lang, true);
      if (!cancelled && out !== null && out !== code) setCode(out);
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, lang, prettierOn]);

  /* ---------- live analysis (debounced) ---------- */
  const [settled, setSettled] = useState(code);
  useEffect(() => {
    const id = setTimeout(() => setSettled(code), 400);
    return () => clearTimeout(id);
  }, [code]);

  const liveIssues = useMemo(
    () => (settled.trim() ? analyzeCode(settled, lang, ui).issues.length : 0),
    [settled, lang, ui],
  );

  /* ---------- Fixer: local engine, works offline and in demo mode ---------- */
  const [fixResult, setFixResult] = useState<{
    code: string;
    notes: string[];
    clean: boolean;
  } | null>(null);

  const formatIssue = (i: Issue) =>
    `${ar ? 'سطر' : 'Line'} ${i.line}: ${i.message}${
      i.fixed ? '' : ar ? ' — يحتاج تعديل يدوي' : ' — needs a manual fix'
    }`;

  const runFix = () => {
    const r = analyzeCode(code, lang, ui);
    setFixResult({
      code: r.fixed,
      notes: r.issues.map(formatIssue),
      clean: r.issues.length === 0,
    });
  };
  const applyFix = () => {
    if (fixResult) {
      setCode(fixResult.code);
      setFixResult(null);
    }
  };
  // a fix report belongs to the code it was made for
  useEffect(() => {
    setFixResult(null);
  }, [code]);

  /* ---------- Suggestions: automatic, toggle with the Tips button ---------- */
  const [tipsOn, setTipsOn] = useState(true);
  const [runDiagnostic, setRunDiagnostic] = useState<{
    code: string;
    lang: LangId;
    error: string;
  } | null>(null);
  const executionSuggestion = useMemo(() => {
    if (
      !runDiagnostic ||
      runDiagnostic.code !== code ||
      runDiagnostic.lang !== lang
    ) {
      return null;
    }
    return getExecutionSuggestion(runDiagnostic.error, lang, ui);
  }, [runDiagnostic, code, lang, ui]);
  const suggestions = useMemo(() => {
    if (!tipsOn) return [];
    const local = getSuggestions(settled, lang, ui);
    return executionSuggestion ? [executionSuggestion, ...local] : local;
  }, [tipsOn, settled, lang, ui, executionSuggestion]);
  useEffect(() => {
    setRunDiagnostic(null);
  }, [code, lang]);
  const starterTips = useMemo(() => getTips(lang, ui), [lang, ui]);
  const onApplySuggestion = (s: Suggestion) =>
    setCode((c) => applySuggestion(c, s));

  /* ---------- Explainer (side drawer) ---------- */
  const explainer = useServiceAction();
  const asker = useServiceAction();
  const [drawer, setDrawer] = useState(false);
  const [outLang, setOutLang] = usePersistedState<Lang>('explain.lang', uiLang);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const pendingQ = useRef(false);

  // كاش الشرح: المفتاح = لغة الشرح + لغة البرمجة + الكود
  const explainCache = useRef(new Map<string, string[]>());
  const [cachedNotes, setCachedNotes] = useState<string[] | null>(null);
  const pendingKey = useRef<string | null>(null);
  const keyFor = (l: Lang) => `${l}|${lang}|${code}`;

  const runExplain = (l: Lang) => {
    const key = keyFor(l);
    const hit = explainCache.current.get(key);
    if (hit) {
      pendingKey.current = null;
      setCachedNotes(hit); // نفس الشرح، بدون طلب جديد
      return;
    }
    pendingKey.current = key;
    setCachedNotes(null);
    void explainer.run({
      action: 'explain',
      code,
      from: lang,
      explainLang: l,
    });
  };
  const onExplain = () => {
    setDrawer(true);
    runExplain(outLang);
  };
  // تبديل لغة الشرح: إذا مخزّن يطلع فوراً، وإلا يولّد
  const changeOutLang = (l: Lang) => {
    if (l === outLang) return;
    setOutLang(l);
    runExplain(l);
  };

  // لما يخلص التوليد، خزّن النتيجة
  useEffect(() => {
    if (explainer.status === 'done' && explainer.result && pendingKey.current) {
      const notes = explainer.result.notes;
      const wrongScript =
        pendingKey.current.startsWith('ar|') &&
        !notes.some((n) => /[\u0600-\u06FF]/.test(n));
      if (!wrongScript) explainCache.current.set(pendingKey.current, notes);
      pendingKey.current = null;
    }
  }, [explainer.status, explainer.result]);
  const onAsk = (question: string) => {
    pendingQ.current = true;
    setChat((c) => [...c, { q: question }]);
    void asker.run({
      action: 'ask',
      code,
      from: lang,
      explainLang: outLang,
      question,
    });
  };
  useEffect(() => {
    if (!pendingQ.current) return;
    if (asker.status === 'done' && asker.result) {
      pendingQ.current = false;
      const { notes, code: snippet } = asker.result;
      setChat((c) =>
        c.map((m, i) =>
          i === c.length - 1
            ? {
                ...m,
                a: notes.map((n) => translateKey(outLang, n)),
                code: snippet || undefined,
              }
            : m,
        ),
      );
    } else if (asker.status === 'error') {
      pendingQ.current = false;
      setChat((c) =>
        c.map((m, i) =>
          i === c.length - 1
            ? {
                ...m,
                error: asker.error ?? translateKey(outLang, 'err.service'),
              }
            : m,
        ),
      );
    }
  }, [asker.status, asker.result, asker.error, outLang]);
  const explainItems = (cachedNotes ?? explainer.result?.notes ?? []).map(
    (message) => translateKey(outLang, message),
  );

  /* ---------- Run (the result panel appears only after pressing Run) ---------- */
  const remote = useServiceAction();
  const [showOutput, setShowOutput] = useState(false);
  const [htmlPreview, setHtmlPreview] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState(false); // جافاسكربت يحتاج صفحة (DOM)
  const [local, setLocal] = useState({ busy: false, text: '' });
  const [runStatus, setRunStatus] = useState<
    'idle' | 'running' | 'success' | 'error'
  >('idle');
  const [runDurationMs, setRunDurationMs] = useState<number | null>(null);
  const [splitPercent, setSplitPercent] = useState(55);
  const splitRef = useRef<HTMLDivElement | null>(null);
  const [askPrompt, setAskPrompt] = useState<string | null>(null);
  const [askMulti, setAskMulti] = useState(false);
  const [answer, setAnswer] = useState('');
  const resolveRef = useRef<((value: string | null) => void) | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const running = local.busy;
  const outputText = local.text;

  const append = (text: string) =>
    setLocal((current) => ({ ...current, text: current.text + text }));

  const io: RunIO = {
    onOutput: append,
    onStop: (stop) => {
      stopRef.current = stop;
    },
    onInput: (prompt, options) =>
      new Promise((resolve) => {
        if (!options?.multiline) append(prompt);
        resolveRef.current = resolve;
        setAskMulti(!!options?.multiline);
        setAskPrompt(prompt);
      }),
  };

  const submitInput = () => {
    if (!askMulti) append(`${answer}\n`);
    resolveRef.current?.(answer);
    resolveRef.current = null;
    setAnswer('');
    setAskPrompt(null);
  };

  const stopRun = () => {
    stopRef.current?.();
    stopRef.current = null;
    resolveRef.current?.(null);
    resolveRef.current = null;
    setAskPrompt(null);
    setAnswer('');
  };

  const onRun = async () => {
    setShowOutput(true);
    setPreviewMode(false);
    setRunDiagnostic(null);
    setRunStatus('running');
    setRunDurationMs(null);
    const startedAt = performance.now();
    const detected = auto ? await detectLangSmart(code) : null;
    if (detected && !isLangId(detected)) {
      setHtmlPreview(null);
      setPreviewMode(false);
      setRunStatus('error');
      setRunDurationMs(Math.round(performance.now() - startedAt));
      setLocal({
        busy: false,
        text: t('ed.unsupportedLanguage').replace(
          '{language}',
          detected.toUpperCase(),
        ),
      });
      return;
    }
    const runLang =
      auto && detected && isLangId(detected) && detected !== dismissed.current
        ? detected
        : lang;
    if (runLang !== lang) {
      setLang(runLang);
      setSuggest(null);
      dismissed.current = null;
    }
    if (runLang === 'html') {
      setLocal({ busy: false, text: '' });
      setHtmlPreview(code);
      setRunStatus('success');
      setRunDurationMs(Math.round(performance.now() - startedAt));
      return;
    }
    stopRef.current = null;
    resolveRef.current = null;
    setAskPrompt(null);
    setAnswer('');
    setLocal({ busy: true, text: '' });
    try {
      const result = await runAnyCode(code, runLang, io);
      const elapsed = Math.round(performance.now() - startedAt);
      // الكود يحتاج DOM والـ Worker ما عنده: نشغله داخل iframe
      if (
        runLang === 'javascript' &&
        result.error &&
        /\b(document|window|localStorage|sessionStorage) is not defined/.test(
          result.error,
        )
      ) {
        setHtmlPreview(
          `<!doctype html><meta charset="utf-8"><body><script>\n${code.replace(/<\/script/gi, '<\\/script')}\n</script></body>`,
        );
        setPreviewMode(true);
        setLocal({ busy: false, text: '' });
        setRunStatus('success');
        setRunDurationMs(elapsed);
        return;
      }
      setRunDurationMs(elapsed);
      if (result.error) {
        setRunDiagnostic({ code, lang: runLang, error: result.error });
        setRunStatus('error');
      } else if (result.timedOut) {
        setRunStatus('error');
      } else {
        setRunStatus('success');
      }
      const text = result.timedOut
        ? t('ed.timeout')
        : [result.output, result.error].filter(Boolean).join('\n');
      setLocal((current) => ({ busy: false, text: current.text + text }));
    } catch (error) {
      setRunDurationMs(Math.round(performance.now() - startedAt));
      setRunStatus('error');
      const text = error instanceof Error ? error.message : String(error);
      setLocal((current) => ({ busy: false, text: current.text + text }));
    } finally {
      stopRef.current = null;
    }
  };

  // code sent from the translator page: run it once, right after the page opens
  const autoRan = useRef(false);
  useEffect(() => {
    if (!handoff || autoRan.current) return;
    autoRan.current = true;
    void onRun();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearOutput = () => {
    setLocal((current) => ({ ...current, text: '' }));
    setRunStatus('idle');
    setRunDurationMs(null);
    setRunDiagnostic(null);
  };

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const container = splitRef.current;
    if (!container) return;
    event.preventDefault();
    const rect = container.getBoundingClientRect();
    const onMove = (moveEvent: PointerEvent) => {
      if (rect.width <= 0) return;
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      setSplitPercent(Math.min(72, Math.max(28, pct)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const parsedErrors = useMemo(
    () =>
      runDiagnostic?.error ? parseErrorLocations(runDiagnostic.error) : [],
    [runDiagnostic],
  );

  /* ---------- clear / toolbar ---------- */
  const clear = () => {
    stopRun();
    setCode('');
    setAuto(true);
    setSuggest(null);
    dismissed.current = null;
    setNotice(null);
    setShowOutput(false);
    setRunStatus('idle');
    setRunDurationMs(null);
    setRunDiagnostic(null);
    setHtmlPreview(null);
    setLocal({ busy: false, text: '' });
    setFixResult(null);
    remote.reset();
    explainer.reset();
    explainCache.current.clear();
    setCachedNotes(null);
    pendingKey.current = null;
    asker.reset();
    pendingQ.current = false;
    setChat([]);
  };
  const sourceActions = useSourceActions({
    value: code,
    lang,
    onChange: setCode,
    onClear: clear,
  });
  const empty = !code.trim();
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
      label: t('ed.fix'),
      icon: Wrench,
      onClick: runFix,
      disabled: empty,
    },
    {
      key: 'explain',
      label: t('a.explain'),
      icon: Lightbulb,
      onClick: onExplain,
      disabled: empty,
    },
    {
      key: 'run',
      label: running ? t('ed.running') : t('ed.run'),
      icon: Play,
      tone: 'success',
      onClick: () => void onRun(),
      disabled: empty || running,
      loading: running,
    },
  ];

  const hasFix = !!fixResult;
  const showRight = showOutput || hasFix;

  return (
    <>
      <PageHeader title={t('ed.title')} desc={t('ed.desc')} />

      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-2 sm:mb-4 sm:gap-3 sm:p-3">
        <LanguageSelector
          label={t('lbl.language')}
          value={lang}
          onChange={pickLanguage}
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
          aria-pressed={tipsOn}
          onClick={() => setTipsOn((v) => !v)}
          className={`ms-auto inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            tipsOn
              ? 'border-accent/40 bg-accent/10 text-fg'
              : 'border-line text-muted hover:bg-line hover:text-fg'
          }`}
        >
          <Sparkles className="size-3.5" aria-hidden />
          <span className="hidden sm:inline">
            {ar ? 'اقتراحات' : 'Suggestions'}
          </span>
          {suggestions.length > 0 && (
            <span className="rounded bg-line px-1.5 text-[11px] text-muted">
              {suggestions.length}
            </span>
          )}
        </button>

        {unsupportedLang && (
          <span
            role="status"
            className="w-full rounded-lg border border-warning/40 bg-warning/10 px-3 py-1.5 text-sm"
          >
            {t('ed.unsupportedLanguage').replace(
              '{language}',
              unsupportedLang.toUpperCase(),
            )}
          </span>
        )}
      </div>

      {notice && (
        <div className="mb-4">
          <ErrorMessage message={notice} />
        </div>
      )}
      {remote.status === 'error' && (
        <div className="mb-4">
          <ErrorMessage message={remote.error ?? t('err.service')} />
        </div>
      )}

      <div
        ref={splitRef}
        dir="ltr"
        style={{ '--split-left': `${splitPercent}%` } as CSSProperties}
        className={`grid gap-4 ${showRight ? 'lg:grid-cols-[minmax(0,var(--split-left))_10px_minmax(0,1fr)] lg:gap-0' : ''}`}
      >
        <div dir={dir} className="relative min-w-0">
          <CodePanel
            title={t('lbl.input')}
            lang={lang}
            value={code}
            onChange={setCode}
            actions={[...tools, ...sourceActions]}
            height="520px"
          />
          {tipsOn && (
            <SuggestionsPanel
              title={ar ? 'اقتراحات' : 'Suggestions'}
              items={suggestions}
              tips={starterTips}
              hasCode={!!settled.trim()}
              problems={fixResult ? 0 : liveIssues}
              labels={
                ar
                  ? {
                      problems: 'اكتشفت {n} مشكلة بالكود',
                      fixAll: 'صلّح الكل',
                      apply: 'طبّق الاقتراح',
                      clean: 'الكود يبدو سليم، شغل ممتاز.',
                      tips: 'نصائح للمبتدئين',
                    }
                  : {
                      problems: '{n} problems found in your code',
                      fixAll: 'Fix all',
                      apply: 'Apply suggestion',
                      clean: 'Your code looks clean, nice work.',
                      tips: 'Beginner tips',
                    }
              }
              onFix={runFix}
              onApply={onApplySuggestion}
              dir={ar ? 'rtl' : 'ltr'}
            />
          )}
        </div>

        {showRight && (
          <div
            role="separator"
            aria-orientation="vertical"
            onPointerDown={startResize}
            className="group hidden cursor-col-resize select-none items-center justify-center lg:flex"
          >
            <div className="h-12 w-1 rounded-full bg-line transition group-hover:bg-accent" />
          </div>
        )}

        {showRight && (
          <div dir={dir} className="box-pop flex min-w-0 flex-col gap-4">
            {showOutput && (runStatus !== 'idle' || runDurationMs !== null) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={`size-2 rounded-full ${
                      runStatus === 'running'
                        ? 'animate-pulse bg-accent'
                        : runStatus === 'success'
                          ? 'bg-success'
                          : runStatus === 'error'
                            ? 'bg-danger'
                            : 'bg-muted'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="font-medium">
                    {runStatus === 'running'
                      ? t('ed.statusRunning')
                      : runStatus === 'success'
                        ? t('ed.statusSuccess')
                        : runStatus === 'error'
                          ? t('ed.statusError')
                          : ''}
                  </span>
                </div>
                {runDurationMs !== null && (
                  <span className="inline-flex items-center gap-1.5 text-muted">
                    <Clock className="size-3.5" aria-hidden="true" />
                    <span>
                      {t('ed.execTime')}: {formatDuration(runDurationMs)}
                    </span>
                  </span>
                )}
              </div>
            )}
            {showOutput &&
              (lang === 'html' || previewMode ? (
                <HtmlPreviewPanel source={htmlPreview ?? ''} />
              ) : (
                <ResultPanel
                  title={t('ed.output')}
                  lang={lang}
                  value={outputText}
                  filename="output"
                  emptyTitle={t('ed.outputEmpty')}
                  height={
                    hasFix
                      ? '180px'
                      : parsedErrors.length > 0
                        ? '360px'
                        : '520px'
                  }
                  ext="txt"
                  editorLanguage="plaintext"
                  autoScrollToEnd
                  onClear={clearOutput}
                />
              ))}
            {showOutput && parsedErrors.length > 0 && (
              <div className="rounded-xl border border-danger/40 bg-danger/5 p-3">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-danger">
                  <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                  <span>{t('ed.errorConsole')}</span>
                </div>
                <ul className="flex max-h-36 flex-col gap-1.5 overflow-y-auto text-xs">
                  {parsedErrors.map((err, idx) => (
                    <li
                      key={`${err.line ?? 'x'}-${idx}`}
                      className="flex flex-wrap items-baseline gap-2 rounded-md bg-surface/70 px-2.5 py-1.5"
                    >
                      {err.line !== undefined && (
                        <span className="shrink-0 rounded bg-danger/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-danger">
                          {err.column !== undefined
                            ? t('ed.lineCol')
                                .replace('{line}', String(err.line))
                                .replace('{col}', String(err.column))
                            : t('ed.lineOnly').replace(
                                '{line}',
                                String(err.line),
                              )}
                        </span>
                      )}
                      <span className="font-mono text-fg break-all" dir="ltr">
                        {err.message}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {askPrompt !== null && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  submitInput();
                }}
                className="flex flex-col gap-2 rounded-xl border border-accent/40 bg-accent/10 p-2"
              >
                <span className="px-2 pt-1 text-sm text-muted">
                  {askMulti ? t('ed.stdinLabel') : askPrompt}
                </span>
                {askMulti ? (
                  <textarea
                    autoFocus
                    dir="auto"
                    rows={4}
                    maxLength={10_000}
                    value={answer}
                    onChange={(event) => setAnswer(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.key === 'Enter' &&
                        (event.ctrlKey || event.metaKey)
                      ) {
                        event.preventDefault();
                        submitInput();
                      }
                    }}
                    placeholder={t('ed.stdinPlaceholder')}
                    className="min-w-0 resize-none rounded-md bg-transparent px-2 py-1 text-sm outline-none"
                  />
                ) : (
                  <input
                    autoFocus
                    dir="auto"
                    maxLength={10_000}
                    value={answer}
                    onChange={(event) => setAnswer(event.target.value)}
                    className="min-w-0 rounded-md bg-transparent px-2 py-1 text-sm outline-none"
                  />
                )}
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="submit"
                    className="rounded-md bg-accent px-3 py-1 text-xs font-medium text-accent-fg"
                  >
                    {t('ed.inputOk')}
                  </button>
                  <button
                    type="button"
                    onClick={stopRun}
                    className="rounded-md px-3 py-1 text-xs text-muted hover:bg-line"
                  >
                    {t('ed.stopRun')}
                  </button>
                </div>
              </form>
            )}
            {fixResult && (
              <>
                <ExplanationPanel
                  title={t('fx.report')}
                  tone="warn"
                  items={fixResult.notes}
                  dir={ar ? 'rtl' : 'ltr'}
                  empty={{
                    title: ar
                      ? 'ما لقيت أخطاء بالكود'
                      : 'No problems found in the code',
                  }}
                />
                {!fixResult.clean && (
                  <>
                    <ResultPanel
                      title={t('lbl.corrected')}
                      lang={lang}
                      value={fixResult.code}
                      filename="corrected"
                      emptyTitle={t('fx.empty')}
                      height="240px"
                    />
                    <button
                      type="button"
                      onClick={applyFix}
                      className="self-start rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-fg transition hover:opacity-90"
                    >
                      {t('ed.apply')}
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      <ExplainDrawer
        open={drawer}
        onClose={() => setDrawer(false)}
        loading={!cachedNotes && explainer.status === 'loading'}
        error={
          !cachedNotes && explainer.status === 'error'
            ? (explainer.error ?? translateKey(outLang, 'err.service'))
            : undefined
        }
        items={explainItems}
        outLang={outLang}
        onOutLang={changeOutLang}
        chat={chat}
        asking={asker.status === 'loading'}
        onAsk={onAsk}
      />
    </>
  );
}
