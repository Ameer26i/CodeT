import { Moon, Sun } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useTheme } from '../../theme/ThemeContext';

export function ThemeToggle() {
  const { t } = useI18n();
  const { theme, toggle } = useTheme();
  return (
    <button type="button" onClick={toggle} aria-label={t('toggle.theme')} title={t('toggle.theme')}
      className="grid size-9 place-items-center rounded-lg border border-line text-muted transition hover:bg-page hover:text-fg">
      {theme === 'dark' ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
    </button>
  );
}
