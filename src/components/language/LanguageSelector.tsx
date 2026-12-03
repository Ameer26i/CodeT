import { LANGUAGES, getLang, type LangId } from '../../data/languages';
import { CustomSelect, type SelectOption } from '../ui/CustomSelect';

export function LangBadge({ id }: { id: LangId }) {
  if (id === 'cpp' || id === 'html') return null;
  const l = getLang(id);
  if (l.badge === l.label) return null;
  return (
    <span aria-hidden className="inline-flex h-6 min-w-7 items-center justify-center rounded bg-line px-1 text-[11px] font-bold text-fg">
      {l.badge}
    </span>
  );
}

interface Props { value: LangId; onChange: (id: LangId) => void; label: string }

export function LanguageSelector({ value, onChange, label }: Props) {
  const options: SelectOption<LangId>[] = LANGUAGES.map((language) => ({
    value: language.id,
    label: language.label,
  }));

  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <CustomSelect
        value={value}
        onChange={onChange}
        options={options}
        ariaLabel={label}
        className="py-1.5"
        renderValue={(option) => (
          <span className="flex items-center gap-2">
            <LangBadge id={value} />
            <span dir="ltr">{option?.label}</span>
          </span>
        )}
      />
    </div>
  );
}
