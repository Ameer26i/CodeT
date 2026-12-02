import { useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { translateKey, useI18n, type Lang } from '../i18n';
import type { LangId } from '../data/languages';
import { useServiceAction } from '../hooks/useServiceAction';
import { useSourceActions } from '../hooks/useSourceActions';
import { LanguageSelector } from '../components/language/LanguageSelector';
import { CodePanel } from '../components/editor/CodePanel';
import { ExplanationPanel } from '../components/editor/ExplanationPanel';
import { ErrorMessage } from '../components/feedback/States';
import { TranslateButton } from '../components/ui/TranslateButton';
import { PageHeader } from '../components/ui/PageHeader';

export default function ExplainerPage() {
  const { t, lang: uiLang } = useI18n();
  const [from, setFrom] = useState<LangId>('python');
  const [code, setCode] = useState('');
  const [outLang, setOutLang] = useState<Lang>(uiLang);
  const { status, result, run, reset } = useServiceAction();
  const clear = () => { setCode(''); reset(); };
  const actions = useSourceActions({ value: code, lang: from, onChange: setCode, onClear: clear });
  const items = (result?.notes ?? []).map((k) => translateKey(outLang, k));

  return (
    <>
      <PageHeader title={t('ex.title')} desc={t('ex.desc')} />
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
        <LanguageSelector label={t('lbl.language')} value={from} onChange={setFrom} />
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted">{t('lbl.explainIn')}</span>
          <select value={outLang} onChange={(e) => setOutLang(e.target.value as Lang)} className="rounded-lg border border-line bg-page px-2 py-2 text-sm font-medium">
            <option value="en" className="bg-surface text-fg">English</option>
            <option value="ar" className="bg-surface text-fg">العربية</option>
          </select>
        </label>
        <div className="w-full sm:ms-auto sm:w-auto">
          <TranslateButton icon={Lightbulb} label={t('a.explain')} loadingLabel={t('a.explaining')} loading={status === 'loading'} disabled={!code.trim()}
            onClick={() => void run({ action: 'explain', code, from, explainLang: outLang })} />
        </div>
      </div>
      {status === 'error' && <div className="mb-4"><ErrorMessage message={t('err.service')} /></div>}
      <div className="grid gap-4 lg:grid-cols-2">
        <CodePanel title={t('lbl.input')} lang={from} value={code} onChange={setCode} actions={actions} />
        <ExplanationPanel title={t('ex.output')} items={items} dir={outLang === 'ar' ? 'rtl' : 'ltr'} empty={{ title: t('ex.empty') }} />
      </div>
    </>
  );
}
