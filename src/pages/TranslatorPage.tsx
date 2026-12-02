import { useState, type ReactNode } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { translateKey, useI18n } from '../i18n';
import { getLang, type LangId } from '../data/languages';
import { useServiceAction, type Status } from '../hooks/useServiceAction';
import { useSourceActions } from '../hooks/useSourceActions';
import { LanguageSelector } from '../components/language/LanguageSelector';
import { CodePanel } from '../components/editor/CodePanel';
import { ResultPanel } from '../components/editor/ResultPanel';
import { ExplanationPanel } from '../components/editor/ExplanationPanel';
import { EmptyState, ErrorMessage } from '../components/feedback/States';
import { TranslateButton } from '../components/ui/TranslateButton';
import { PageHeader } from '../components/ui/PageHeader';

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
  const [from, setFrom] = useState<LangId>('python');
  const [to, setTo] = useState<LangId>('javascript');
  const [source, setSource] = useState('');
  const [tab, setTab] = useState<Tab>('explanation');
  const { status, result, error, run, reset } = useServiceAction();
  const translated = result?.code ?? '';

  const clear = () => {
    setSource('');
    reset();
  };
  const swap = () => {
    setFrom(to);
    setTo(from);
    if (translated) setSource(translated);
    reset();
  };
  const actions = useSourceActions({
    value: source,
    lang: from,
    onChange: setSource,
    onClear: clear,
  });
  const submit = () =>
    void run({ action: 'translate', code: source, from, to });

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
          onChange={setFrom}
        />
        <button
          type="button"
          onClick={swap}
          aria-label={t('a.swap')}
          title={t('a.swap')}
          className="grid size-9 place-items-center rounded-lg border border-line text-muted transition hover:bg-page hover:text-fg"
        >
          <ArrowLeftRight className="size-4" aria-hidden />
        </button>
        <LanguageSelector label={t('lbl.target')} value={to} onChange={setTo} />
        <div className="w-full sm:ms-auto sm:w-auto">
          <TranslateButton
            label={t('a.translate')}
            loadingLabel={t('a.translating')}
            loading={status === 'loading'}
            disabled={!source.trim()}
            onClick={submit}
          />
        </div>
      </div>
      {status === 'error' && (
        <div className="mb-4">
          <ErrorMessage message={error ?? t('err.service')} />
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <CodePanel
          title={t('lbl.sourceCode')}
          lang={from}
          value={source}
          onChange={setSource}
          actions={actions}
        />
        <ResultPanel
          title={t('lbl.translated')}
          lang={to}
          value={translated}
          filename="translated"
          emptyTitle={t('tr.empty')}
          emptyBody={t('tr.emptyBody')}
        />
      </div>
      <div className="mt-4">
        <div
          role="tablist"
          className="mb-3 flex gap-1 overflow-x-auto border-b border-line"
        >
          {TABS.map(({ id, key }) => (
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
              {t(key)}
            </button>
          ))}
        </div>
        <div role="tabpanel">
          {tab === 'explanation' && (
            <ExplanationPanel
              items={(result?.notes ?? []).map((message) => translateKey(uiLang, message))}
              empty={{ title: t('tr.empty'), body: t('tr.emptyBody') }}
            />
          )}
          {tab === 'warnings' && (
            <ExplanationPanel
              tone="warn"
              items={(result?.warnings ?? []).map((message) => translateKey(uiLang, message))}
              empty={{ title: t('tr.noWarnings') }}
            />
          )}
          {tab === 'status' && (
            <section
              aria-live="polite"
              className="rounded-xl border border-line bg-surface p-4 text-sm"
            >
              <dl className="grid gap-4 sm:grid-cols-3">
                <Stat label={t('tr.status')}>{t(STATUS_KEY[status])}</Stat>
                <Stat label={`${t('lbl.source')} / ${t('lbl.target')}`}>
                  <span dir="ltr">
                    {getLang(from).label} → {getLang(to).label}
                  </span>
                </Stat>
                <Stat label={t('ai.badge')}>{t('ai.note')}</Stat>
              </dl>
            </section>
          )}
          {tab === 'compare' &&
            (result ? (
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
