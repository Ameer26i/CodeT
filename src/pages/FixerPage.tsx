import { useState } from 'react';
import { Wrench } from 'lucide-react';
import { translateKey, useI18n } from '../i18n';
import type { LangId } from '../data/languages';
import { useServiceAction } from '../hooks/useServiceAction';
import { useSourceActions } from '../hooks/useSourceActions';
import { LanguageSelector } from '../components/language/LanguageSelector';
import { CodePanel } from '../components/editor/CodePanel';
import { ResultPanel } from '../components/editor/ResultPanel';
import { ExplanationPanel } from '../components/editor/ExplanationPanel';
import { ErrorMessage } from '../components/feedback/States';
import { TranslateButton } from '../components/ui/TranslateButton';
import { PageHeader } from '../components/ui/PageHeader';

export default function FixerPage() {
  const { t, lang: uiLang } = useI18n();
  const [from, setFrom] = useState<LangId>('python');
  const [code, setCode] = useState('');
  const { status, result, error, run, reset } = useServiceAction();
  const clear = () => { setCode(''); reset(); };
  const actions = useSourceActions({ value: code, lang: from, onChange: setCode, onClear: clear });

  return (
    <>
      <PageHeader title={t('fx.title')} desc={t('fx.desc')} />
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
        <LanguageSelector label={t('lbl.language')} value={from} onChange={setFrom} />
        <div className="w-full sm:ms-auto sm:w-auto">
          <TranslateButton icon={Wrench} label={t('a.detect')} loadingLabel={t('a.detecting')} loading={status === 'loading'} disabled={!code.trim()}
            onClick={() => void run({ action: 'fix', code, from })} />
        </div>
      </div>
      {status === 'error' && <div className="mb-4"><ErrorMessage message={error ?? t('err.service')} /></div>}
      <div className="grid gap-4 lg:grid-cols-2">
        <CodePanel title={t('lbl.input')} lang={from} value={code} onChange={setCode} actions={actions} height="520px" />
        <div className="flex flex-col gap-4">
          <ExplanationPanel title={t('fx.report')} tone="warn" items={(result?.notes ?? []).map((message) => translateKey(uiLang, message))} empty={{ title: t('fx.empty') }} />
          <ResultPanel title={t('lbl.corrected')} lang={from} value={result?.code ?? ''} filename="corrected" emptyTitle={t('fx.empty')} height="300px" />
        </div>
      </div>
    </>
  );
}
