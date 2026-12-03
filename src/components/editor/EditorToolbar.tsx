import type { LucideIcon } from 'lucide-react';
import { getLang, type LangId } from '../../data/languages';
import { LangBadge } from '../language/LanguageSelector';

export interface ToolbarAction { key: string; label: string; icon: LucideIcon; onClick: () => void; disabled?: boolean; tone?: 'success'; active?: boolean }

export function EditorToolbar({ title, lang, actions }: { title: string; lang: LangId; actions: ToolbarAction[] }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="inline-flex items-center gap-1.5" dir="ltr">
          <LangBadge id={lang} />
          <span className="text-xs text-muted">{getLang(lang).label}</span>
        </span>
      </div>
      <div className="flex items-center gap-1">
        {actions.map(({ key, label, icon: Icon, onClick, disabled, tone, active }) => (
          <button key={key} type="button" onClick={onClick} disabled={disabled} aria-pressed={active}
            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition hover:bg-line hover:text-fg disabled:pointer-events-none disabled:opacity-40 ${active ? 'bg-line text-fg' : 'text-muted'}`}>
            <Icon className={`size-3.5 ${tone === 'success' ? 'text-success' : ''}`} aria-hidden />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
