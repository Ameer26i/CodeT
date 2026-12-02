import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { Lang } from '../../i18n';
import { CustomSelect, type SelectOption } from '../ui/CustomSelect';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  loading: boolean;
  error?: string;
  items: string[];
  emptyLabel: string;
  outLang: Lang;
  onOutLang: (lang: Lang) => void;
  outLabel: string;
}

export function ExplainDrawer({
  open,
  onClose,
  title,
  closeLabel,
  loading,
  error,
  items,
  emptyLabel,
  outLang,
  onOutLang,
  outLabel,
}: Props) {
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const outputLanguages: SelectOption<Lang>[] = [
    { value: 'en', label: 'English' },
    { value: 'ar', label: 'العربية' },
  ];

  const close = () => {
    const target = returnFocusRef.current;
    if (target?.isConnected) target.focus();
    onCloseRef.current();
  };

  useEffect(() => {
    if (!open) return;
    const activeElement = document.activeElement;
    returnFocusRef.current =
      activeElement instanceof HTMLElement ? activeElement : null;
    closeButtonRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return createPortal(
    <>
      <div
        onClick={close}
        aria-hidden
        className={`fixed inset-0 z-40 bg-black/40 transition-opacity duration-300 ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        aria-hidden={!open}
        inert={!open}
        className={`fixed inset-y-0 inset-e-0 z-50 flex w-full max-w-md flex-col border-s border-line bg-page shadow-2xl transition-transform duration-300 ease-out ${
          open ? 'translate-x-0' : 'ltr:translate-x-full rtl:-translate-x-full'
        }`}
      >
        <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-muted">{outLabel}</span>
              <CustomSelect
                value={outLang}
                onChange={onOutLang}
                options={outputLanguages}
                ariaLabel={outLabel}
                className="py-1 text-xs"
              />
            </div>
            <button
              type="button"
              ref={closeButtonRef}
              onClick={close}
              aria-label={closeLabel}
              className="rounded-md p-1 text-muted transition hover:bg-line hover:text-fg"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </header>

        <div
          className="flex-1 space-y-3 overflow-y-auto p-4"
          dir={outLang === 'ar' ? 'rtl' : 'ltr'}
        >
          {loading &&
            [0, 1, 2].map((item) => (
              <div
                key={item}
                className="h-16 animate-pulse rounded-xl bg-line/60"
              />
            ))}
          {error && <p className="text-sm text-danger">{error}</p>}
          {!loading && !error && items.length === 0 && (
            <p className="text-sm text-muted">{emptyLabel}</p>
          )}
          {!loading &&
            items.map((text, index) => (
              <div
                key={`${index}-${text}`}
                style={{
                  transitionDelay: open ? `${200 + index * 120}ms` : '0ms',
                }}
                className={`flex gap-3 rounded-xl border border-line bg-surface p-3 text-sm transition duration-500 ${
                  open ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'
                }`}
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-line text-xs font-semibold">
                  {index + 1}
                </span>
                <p className="leading-relaxed">{text}</p>
              </div>
            ))}
        </div>
      </aside>
    </>,
    document.body,
  );
}
