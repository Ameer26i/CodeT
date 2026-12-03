import { Languages } from 'lucide-react';
import { useI18n } from '../../i18n';
import { SlotText } from './SlotText';

type LanguageToggleProps = {
  target?: 'en' | 'ar';
  onToggle?: () => void;
};

export function LanguageToggle({ target, onToggle }: LanguageToggleProps) {
  const { lang, setLang, t } = useI18n();
  const fallback = lang === 'en' ? 'ar' : 'en';
  const next = target ?? fallback;
  return (
    <button
      type="button"
      onClick={() => (onToggle ? onToggle() : setLang(fallback))}
      aria-label={t('toggle.lang')}
      title={t('toggle.lang')}
      dir="ltr"
      className="inline-flex h-9 items-center rounded-lg border border-line px-2.5 text-sm font-medium text-muted transition hover:bg-page hover:text-fg"
    >
      <span lang={next}>
        <SlotText
          value={next === 'ar' ? 'العربية' : 'English'}
          adornment={<Languages className="size-4" aria-hidden />}
        />
      </span>
    </button>
  );
}
