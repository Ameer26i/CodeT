import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { useI18n } from '../i18n';
import { LANGUAGES } from '../data/languages';
import { LangBadge } from '../components/language/LanguageSelector';
import { PageHeader } from '../components/ui/PageHeader';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="rounded-xl border border-line bg-surface p-5"><h2 className="mb-3 font-semibold">{title}</h2>{children}</section>;
}

export default function AboutPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('about.title')} desc={t('about.intro')} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={t('about.caps')}>
          <ul className="space-y-2 text-sm">
            {(['about.cap1', 'about.cap2', 'about.cap3', 'about.cap4'] as const).map((k) => (
              <li key={k} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-fg" aria-hidden />{t(k)}</li>
            ))}
          </ul>
        </Section>
        <Section title={t('about.project')}>
          <p className="text-sm leading-6 text-muted">{t('about.p1')}</p>
          <p className="mt-2 text-sm leading-6 text-muted">{t('about.p2')}</p>
        </Section>
        <div className="lg:col-span-2">
          <Section title={t('about.langs')}>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {LANGUAGES.map((l) => (
                <li key={l.id} className="flex items-center gap-2 rounded-lg border border-line bg-page px-3 py-2 text-sm" dir="ltr"><LangBadge id={l.id} />{l.label}</li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </>
  );
}
