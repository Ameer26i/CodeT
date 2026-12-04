import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useI18n } from '../i18n';
import type { LangId } from '../data/languages';
import { useServiceAction } from '../hooks/useServiceAction';
import { LanguageSelector } from '../components/language/LanguageSelector';
import { ResultPanel } from '../components/editor/ResultPanel';
import { ErrorMessage } from '../components/feedback/States';
import { TranslateButton } from '../components/ui/TranslateButton';
import { PageHeader } from '../components/ui/PageHeader';

export default function GeneratorPage() {
  const { t } = useI18n();
  const [to, setTo] = useState<LangId>('python');
  const [prompt, setPrompt] = useState('');
  const { status, result, error, run } = useServiceAction();

  return (
    <>
      <PageHeader title={t('gn.title')} desc={t('gn.desc')} />
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
        <LanguageSelector
          label={t('lbl.language')}
          value={to}
          onChange={setTo}
        />
        <div className="w-full sm:ms-auto sm:w-auto">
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
        <ResultPanel
          title={t('gn.title')}
          lang={to}
          value={result?.code ?? ''}
          filename="generated"
          emptyTitle={t('tr.empty')}
        />
      </div>
    </>
  );
}
