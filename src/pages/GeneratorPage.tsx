import { useEffect, useState } from 'react';
import { Play, Sparkles } from 'lucide-react';
import { useI18n } from '../i18n';
import { setHandoff } from '../utils/runHandoff';
import type { LangId } from '../data/languages';
import { useServiceAction } from '../hooks/useServiceAction';
import { LanguageSelector } from '../components/language/LanguageSelector';
import { ResultPanel } from '../components/editor/ResultPanel';
import { ErrorMessage } from '../components/feedback/States';
import { TranslateButton } from '../components/ui/TranslateButton';
import { PageHeader } from '../components/ui/PageHeader';
import { AnimatedCode } from '../components/ui/AnimatedCode';
import { AiProgress } from '../components/ui/AiProgress';

export default function GeneratorPage() {
  const { t, lang: uiLang } = useI18n();
  const [to, setTo] = useState<LangId>('python');
  const [prompt, setPrompt] = useState('');
  const { status, result, error, run } = useServiceAction();
  const ar = uiLang === 'ar';
  const genSteps = ar
    ? [
        'قراءة الطلب وفهمه',
        'اختيار البنية المناسبة للكود',
        'كتابة الكود',
        'مراجعة الكود وتنظيمه',
      ]
    : [
        'Reading your request',
        'Planning the code structure',
        'Writing the code',
        'Reviewing and polishing',
      ];

  // الأنميشن يشتغل كل ما توصل نتيجة جديدة
  const [typing, setTyping] = useState(false);
  const [revealEnd, setRevealEnd] = useState(false);
  useEffect(() => {
    if (result?.code) {
      setTyping(true);
      setRevealEnd(false);
    }
  }, [result?.code]);

  const runResult = () => {
    if (!result?.code) return;
    setHandoff({ code: result.code, lang: to });
    window.dispatchEvent(new CustomEvent('codet:goto', { detail: 'code' }));
  };

  return (
    <>
      <PageHeader title={t('gn.title')} desc={t('gn.desc')} />
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
        <LanguageSelector
          label={t('lbl.language')}
          value={to}
          onChange={setTo}
        />
        <div className="flex w-full items-center gap-2 sm:ms-auto sm:w-auto">
          {result?.code && (
            <button
              type="button"
              onClick={runResult}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-medium transition hover:bg-page"
            >
              <Play className="size-4" aria-hidden />
              {uiLang === 'ar' ? 'تشغيل النتيجة' : 'Run result'}
            </button>
          )}
          <TranslateButton
            icon={Sparkles}
            label={t('a.generate')}
            loadingLabel={t('a.generating')}
            loading={status === 'loading'}
            disabled={!prompt.trim()}
            onClick={() => void run({ action: 'generate', prompt, to })}
          />
        </div>
      </div>
      {status !== 'idle' && (
        <div className="mb-4 rounded-xl border border-line bg-surface px-4 py-3">
          <AiProgress
            loading={status === 'loading'}
            steps={genSteps}
            label={ar ? 'يفكر…' : 'Thinking…'}
            doneLabel={ar ? 'فكّر لمدة' : 'Thought for'}
          />
        </div>
      )}
      {status === 'error' && (
        <div className="mb-4">
          <ErrorMessage message={error ?? t('err.service')} />
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <label
          htmlFor="generator-prompt"
          className="flex flex-col rounded-xl border border-line bg-surface p-3"
        >
          <span className="mb-2 text-sm font-semibold">{t('gn.prompt')}</span>
          <textarea
            id="generator-prompt"
            name="prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t('gn.placeholder')}
            className="min-h-72 flex-1 resize-y rounded-lg border border-line bg-page p-3 text-sm leading-6 outline-none focus:border-ring lg:min-h-82.5"
          />
        </label>

        {typing && result?.code ? (
          <AnimatedCode
            code={result.code}
            language={to}
            className="h-130"
            onDone={() => {
              setRevealEnd(true);
              setTyping(false);
            }}
          />
        ) : (
          <ResultPanel
            autoScrollToEnd={revealEnd}
            title={t('gn.title')}
            lang={to}
            value={result?.code ?? ''}
            filename="generated"
            emptyTitle={t('tr.empty')}
          />
        )}
      </div>
    </>
  );
}
