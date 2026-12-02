import { Languages } from 'lucide-react';
import { useI18n } from '../../i18n';

export function LanguageToggle() {
  const { lang, setLang, t } = useI18n();
  const next = lang === 'en' ? 'ar' : 'en';
  return (
    <button type="button" onClick={() => setLang(next)} aria-label={t('toggle.lang')} title={t('toggle.lang')}
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-2.5 text-sm font-medium text-muted transition hover:bg-page hover:text-fg">
      <Languages className="size-4" aria-hidden />
      <span lang={next}>{next === 'ar' ? 'العربية' : 'English'}</span>
    </button>
  );
}
