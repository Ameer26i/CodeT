import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LayoutGrid } from 'lucide-react';
import { useI18n } from '../../i18n';
import { NAV } from '../../config/nav';
import { href, type Route } from '../../router';

const FEATURES = NAV.filter((n) => n.desc);

export function FeaturesMenu({ route }: { route: Route }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [route]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-block">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="features-panel"
        className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium transition hover:bg-page">
        <LayoutGrid className="size-4" aria-hidden />
        {t('features.button')}
        <ChevronDown className={`size-4 text-muted transition ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <div id="features-panel" className="absolute start-0 top-full z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-2">
          {FEATURES.map(({ route: r, key, icon: Icon, desc }) => (
            <a key={r} href={href(r)} aria-current={r === route ? 'page' : undefined}
              className="flex items-start gap-3 rounded-lg p-2.5 transition hover:bg-page">
              <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${r === route ? 'bg-accent text-accent-fg' : 'bg-line text-fg'}`}>
                <Icon className="size-4" aria-hidden />
              </span>
              <span>
                <span className="block text-sm font-medium">{t(key)}</span>
                {desc && <span className="block text-xs leading-5 text-muted">{t(desc)}</span>}
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
