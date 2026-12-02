import { LANGUAGES, getLang, type LangId } from '../../data/languages';

export function LangBadge({ id }: { id: LangId }) {
  const l = getLang(id);
  return (
    <span aria-hidden className="inline-flex h-6 min-w-7 items-center justify-center rounded bg-line px-1 text-[11px] font-bold text-fg">
      {l.badge}
    </span>
  );
}

interface Props { value: LangId; onChange: (id: LangId) => void; label: string }

export function LanguageSelector({ value, onChange, label }: Props) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <span className="flex items-center gap-2 rounded-lg border border-line bg-page px-2 py-1.5">
        <LangBadge id={value} />
        <select value={value} onChange={(e) => onChange(e.target.value as LangId)} aria-label={label}
          className="bg-transparent pe-1 text-sm font-medium outline-none" dir="ltr">
          {LANGUAGES.map((l) => <option key={l.id} value={l.id} className="bg-surface text-fg">{l.label}</option>)}
        </select>
      </span>
    </label>
  );
}
