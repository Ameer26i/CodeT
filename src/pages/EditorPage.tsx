import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AlignLeft, Lightbulb, Play, Sparkles, Wrench } from 'lucide-react';
import { translateKey, useI18n, type Lang } from '../i18n';
import { getLang, isLangId, type LangId } from '../data/languages';
import { detectLang } from '../utils/detectLang';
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
import { ExplainDrawer } from '../components/editor/ExplainDrawer';
import { HtmlPreviewPanel } from '../components/editor/HtmlPreviewPanel';
import { SuggestionsPanel } from '../components/editor/SuggestionsPanel';
import type { ToolbarAction } from '../components/editor/EditorToolbar';
import { ErrorMessage } from '../components/feedback/States';
import { PageHeader } from '../components/ui/PageHeader';

export default function EditorPage() {
  const { t, lang: uiLang, dir } = useI18n();
  const ui: UiLang = uiLang === 'ar' ? 'ar' : 'en';
  const ar = ui === 'ar';
  const [code, setCode] = useState('');
  const [lang, setLang] = useState<LangId>('python');
  const [auto, setAuto] = useState(true); // false once the user picks a language by hand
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
    const d = detectLang(deferred);
    if (d && !isLangId(d)) {
      setSuggest(null);
      setUnsupportedLang(d);
      return;
    }
    setUnsupportedLang(null);
    if (d && dismissed.current && d !== dismissed.current)
      dismissed.current = null;
    setSuggest(d && d !== lang && d !== dismissed.current ? d : null);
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
  const suggestions = useMemo(
    () => {
      if (!tipsOn) return [];
      const local = getSuggestions(settled, lang, ui);
      return executionSuggestion
        ? [executionSuggestion, ...local]
        : local;
    },
    [tipsOn, settled, lang, ui, executionSuggestion],
  );
  useEffect(() => {
    setRunDiagnostic(null);
  }, [code, lang]);
  const starterTips = useMemo(() => getTips(lang, ui), [lang, ui]);
  const onApplySuggestion = (s: Suggestion) =>
    setCode((c) => applySuggestion(c, s));

  /* ---------- Explainer (side drawer) ---------- */
  const explainer = useServiceAction();
  const [drawer, setDrawer] = useState(false);
  const [outLang, setOutLang] = useState<Lang>(uiLang);
  const onExplain = () => {
    setDrawer(true);
    void explainer.run({
      action: 'explain',
      code,
      from: lang,
      explainLang: outLang,
    });
  };
  const explainItems = (explainer.result?.notes ?? []).map((message) =>
    translateKey(outLang, message),
  );

  /* ---------- Run (the result panel appears only after pressing Run) ---------- */
  const remote = useServiceAction();
  const [showOutput, setShowOutput] = useState(false);
  const [htmlPreview, setHtmlPreview] = useState<string | null>(null);
  const [local, setLocal] = useState({ busy: false, text: '' });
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
    setRunDiagnostic(null);
    const detected = auto ? detectLang(code) : null;
    if (detected && !isLangId(detected)) {
      setHtmlPreview(null);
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
      return;
    }
    stopRef.current = null;
    resolveRef.current = null;
    setAskPrompt(null);
    setAnswer('');
    setLocal({ busy: true, text: '' });
    try {
      const result = await runAnyCode(code, runLang, io);
      if (result.error) {
        setRunDiagnostic({ code, lang: runLang, error: result.error });
      }
      const text = result.timedOut
        ? t('ed.timeout')
        : [result.output, result.error].filter(Boolean).join('\n');
      setLocal((current) => ({ busy: false, text: current.text + text }));
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      setLocal((current) => ({ busy: false, text: current.text + text }));
    } finally {
      stopRef.current = null;
    }
  };

  /* ---------- clear / toolbar ---------- */
  const clear = () => {
    stopRun();
    setCode('');
    setAuto(true);
    setSuggest(null);
    dismissed.current = null;
    setNotice(null);
    setShowOutput(false);
    setRunDiagnostic(null);
    setHtmlPreview(null);
    setLocal({ busy: false, text: '' });
    setFixResult(null);
    remote.reset();
    explainer.reset();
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

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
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
          className={`ms-auto inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            tipsOn
              ? 'border-accent/40 bg-accent/10 text-fg'
              : 'border-line text-muted hover:bg-line hover:text-fg'
          }`}
        >
          <Sparkles className="size-3.5" aria-hidden />
          {ar ? 'اقتراحات' : 'Suggestions'}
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
        dir="ltr"
        className={`grid gap-4 ${showRight ? 'lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]' : ''}`}
      >
        <div dir={dir} className="relative">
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
          <div dir={dir} className="box-pop flex flex-col gap-4">
            {showOutput &&
              (lang === 'html' ? (
                <HtmlPreviewPanel source={htmlPreview ?? ''} />
              ) : (
                <ResultPanel
                  title={t('ed.output')}
                  lang={lang}
                  value={outputText}
                  filename="output"
                  emptyTitle={t('ed.outputEmpty')}
                  height={hasFix ? '180px' : '520px'}
                  ext="txt"
                  editorLanguage="plaintext"
                  autoScrollToEnd
                />
              ))}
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
        title={t('ex.output')}
        closeLabel={t('ed.close')}
        loading={explainer.status === 'loading'}
        error={
          explainer.status === 'error'
            ? (explainer.error ?? t('err.service'))
            : undefined
        }
        items={explainItems}
        emptyLabel={t('ex.empty')}
        outLang={outLang}
        onOutLang={setOutLang}
        outLabel={t('lbl.explainIn')}
      />
    </>
  );
}
