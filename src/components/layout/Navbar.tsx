import { useEffect, useState } from 'react';
import { Braces, Menu, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { NAV, type NavItem } from '../../config/nav';
import { href, type Route } from '../../router';
import { LanguageToggle } from '../ui/LanguageToggle';
import { ThemeToggle } from '../ui/ThemeToggle';

function NavLink({ item, active, block }: { item: NavItem; active: boolean; block?: boolean }) {
  const { t } = useI18n();
  const Icon = item.icon;
  return (
    <a href={href(item.route)} aria-current={active ? 'page' : undefined}
      className={`${block ? 'flex py-2.5' : 'inline-flex py-1.5'} items-center gap-2 rounded-lg px-3 text-sm font-medium transition ${active ? 'bg-accent text-accent-fg' : 'text-muted hover:bg-page hover:text-fg'}`}>
      <Icon className="size-4" aria-hidden />
      {t(item.key)}
    </a>
  );
}

export function Navbar({ route }: { route: Route }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [route]);
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4">
        <a href={href('home')} className="flex items-center gap-2 font-semibold" dir="ltr">
          <span className="grid size-8 place-items-center rounded-lg bg-accent text-accent-fg"><Braces className="size-5" aria-hidden /></span>
          Code Translator
        </a>
        <nav aria-label="Main" className="ms-4 hidden items-center gap-1 lg:flex">
          {NAV.map((n) => <NavLink key={n.route} item={n} active={n.route === route} />)}
        </nav>
        <div className="ms-auto flex items-center gap-2">
          <LanguageToggle />
          <ThemeToggle />
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="mobile-nav"
            aria-label={open ? t('nav.close') : t('nav.menu')}
            className="grid size-9 place-items-center rounded-lg border border-line text-muted hover:bg-page hover:text-fg lg:hidden">
            {open ? <X className="size-4" aria-hidden /> : <Menu className="size-4" aria-hidden />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-line bg-surface p-2 lg:hidden">
          {NAV.map((n) => <NavLink key={n.route} item={n} active={n.route === route} block />)}
        </nav>
      )}
    </header>
  );
}
