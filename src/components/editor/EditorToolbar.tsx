import { LoaderCircle, Play, type LucideIcon } from 'lucide-react';
import { getLang, type LangId } from '../../data/languages';
import { LangBadge } from '../language/LanguageSelector';

export interface ToolbarAction {
  key: string;
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'success';
  active?: boolean;
  loading?: boolean;
}

export function EditorToolbar({
  title,
  lang,
  actions,
  showLanguage = true,
}: {
  title: string;
  lang: LangId;
  actions: ToolbarAction[];
  showLanguage?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-line px-3 py-2">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {showLanguage && (
          <span className="inline-flex items-center gap-1.5" dir="ltr">
            <LangBadge id={lang} />
            <span className="text-xs text-muted">{getLang(lang).label}</span>
          </span>
        )}
      </div>
      <div className="-mx-1 flex w-full min-w-0 items-center gap-1 overflow-x-auto px-1 pb-0.5 scrollbar-none sm:mx-0 sm:w-auto sm:max-w-full sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden">
        {actions.map(
          ({
            key,
            label,
            icon: Icon,
            onClick,
            disabled,
            tone,
            active,
            loading,
          }) => (
            <button
              key={key}
              type="button"
              onClick={onClick}
              disabled={disabled}
              aria-pressed={active}
              aria-busy={loading || undefined}
              aria-label={label}
              title={label}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-xs sm:px-2 sm:py-1 font-medium transition hover:bg-line hover:text-fg disabled:pointer-events-none disabled:opacity-40 ${active ? 'bg-line text-fg' : 'text-muted'}`}
            >
              {loading ? (
                <span className="relative size-4 shrink-0" aria-hidden="true">
                  <LoaderCircle className="absolute inset-0 size-4 animate-spin text-success motion-reduce:animate-none" />
                  <Play className="absolute left-1/2 top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 fill-current text-success" />
                </span>
              ) : (
                <Icon
                  className={`size-4 sm:size-3.5 ${tone === 'success' ? 'text-success' : ''}`}
                  aria-hidden="true"
                />
              )}
              <span className="hidden sm:inline">{label}</span>
              {loading && (
                <span className="run-loading-dots" aria-hidden="true">
                  <span className="run-loading-dot" />
                  <span className="run-loading-dot" />
                  <span className="run-loading-dot" />
                </span>
              )}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
