import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Info,
  Lightbulb,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { Suggestion, Tip } from '../../utils/analyzeCode';

type Labels = {
  /** e.g. "{n} problems found" (the {n} is replaced) */
  problems: string;
  fixAll: string;
  apply: string;
  clean: string;
  tips: string;
};

type Props = {
  title: string;
  items: Suggestion[];
  tips: Tip[];
  hasCode: boolean;
  problems: number;
  labels: Labels;
  onFix: () => void;
  onApply: (s: Suggestion) => void;
  dir: 'rtl' | 'ltr';
};

const TONE = {
  error: { Icon: AlertTriangle, cls: 'text-danger' },
  warning: { Icon: AlertTriangle, cls: 'text-warning' },
  info: { Icon: Info, cls: 'text-muted' },
} as const;

/**
 * Lives INSIDE the code box: put it next to <CodePanel> in a `relative`
 * wrapper. It is a slim strip at the bottom of the editor that opens upwards.
 */
export function SuggestionsPanel({
  title,
  items,
  tips,
  hasCode,
  problems,
  labels,
  onFix,
  onApply,
  dir,
}: Props) {
  const [open, setOpen] = useState(false);
  const summary =
    problems > 0
      ? labels.problems.replace('{n}', String(problems))
      : (items[0]?.title ?? (hasCode ? labels.clean : labels.tips));
  const Chevron = open ? ChevronDown : ChevronUp;

  return (
    <section
      dir={dir}
      aria-label={title}
      className="absolute inset-x-2 bottom-2 z-10 flex max-h-[60%] flex-col overflow-hidden rounded-xl border border-line bg-surface/95 shadow-lg backdrop-blur-sm"
    >
      <div className="flex items-center gap-2 px-3 py-1.5">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-start transition hover:opacity-80"
        >
          <Sparkles className="size-4 shrink-0 text-muted" aria-hidden />
          <span className="shrink-0 text-sm font-semibold">{title}</span>
          {items.length > 0 && (
            <span className="shrink-0 rounded-md bg-line px-1.5 py-0.5 text-[11px] text-muted">
              {items.length}
            </span>
          )}
          {!open && (
            <span
              className={`min-w-0 truncate text-xs ${problems > 0 ? 'text-danger' : 'text-muted'}`}
            >
              {summary}
            </span>
          )}
          <Chevron className="ms-auto size-4 shrink-0 text-muted" aria-hidden />
        </button>
        {problems > 0 && (
          <button
            type="button"
            onClick={onFix}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-2.5 py-1 text-xs font-medium text-accent-fg transition hover:opacity-90"
          >
            <Wrench className="size-3.5" aria-hidden />
            {labels.fixAll}
          </button>
        )}
      </div>

      {open && (
        <div className="space-y-2 overflow-auto border-t border-line p-2">
          {problems > 0 && (
            <p
              role="status"
              className="flex items-center gap-2 rounded-lg bg-danger/10 px-3 py-2 text-sm font-medium"
            >
              <AlertTriangle
                className="size-4 shrink-0 text-danger"
                aria-hidden
              />
              {labels.problems.replace('{n}', String(problems))}
            </p>
          )}

          {items.length > 0 && (
            <ul className="space-y-2">
              {items.map((s, idx) => {
                const { Icon, cls } = TONE[s.severity];
                return (
                  <li
                    key={`${s.id}-${s.line ?? 0}-${idx}`}
                    className="flex gap-2.5 rounded-lg border border-line bg-page p-2.5"
                  >
                    <Icon
                      className={`mt-0.5 size-4 shrink-0 ${cls}`}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium">{s.title}</p>
                        {s.line ? (
                          <span
                            dir="ltr"
                            className="rounded bg-line px-1.5 py-0.5 text-[11px] text-muted"
                          >
                            L{s.line}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs leading-5 text-muted">
                        {s.detail}
                      </p>
                      {s.fix && (
                        <button
                          type="button"
                          onClick={() => onApply(s)}
                          className="mt-2 rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-fg transition hover:opacity-90"
                        >
                          {labels.apply}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {items.length === 0 && (
            <>
              {hasCode && problems === 0 && (
                <p className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-sm">
                  <Check className="size-4 shrink-0 text-success" aria-hidden />
                  {labels.clean}
                </p>
              )}
              <h4 className="px-1 pt-1 text-xs font-semibold text-muted">
                {labels.tips}
              </h4>
              <ul className="space-y-2">
                {tips.map((tip) => (
                  <li
                    key={tip.title}
                    className="flex gap-2.5 rounded-lg border border-line bg-page p-2.5"
                  >
                    <Lightbulb
                      className="mt-0.5 size-4 shrink-0 text-muted"
                      aria-hidden
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{tip.title}</p>
                      <p className="mt-0.5 text-xs leading-5 text-muted">
                        {tip.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
