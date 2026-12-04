import { LoaderCircle, Sparkles, type LucideIcon } from 'lucide-react';

interface Props {
  label: string;
  loadingLabel: string;
  loading: boolean;
  disabled?: boolean;
  onClick: () => void;
  icon?: LucideIcon;
}

export function TranslateButton({
  label,
  loadingLabel,
  loading,
  disabled,
  onClick,
  icon: Icon = Sparkles,
}: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      aria-busy={loading}
      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
    >
      {loading ? (
        <LoaderCircle
          className="size-4 animate-spin motion-reduce:animate-none"
          aria-hidden
        />
      ) : (
        <Icon className="size-4" aria-hidden />
      )}
      {loading ? (
        <>
          {loadingLabel}
          <span
            className="-ms-1 mt-1.5 inline-flex items-center gap-0.5"
            aria-hidden
          >
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="size-1 animate-pulse rounded-full bg-current motion-reduce:animate-none"
                style={{ animationDelay: `${i * 200}ms` }}
              />
            ))}
          </span>
        </>
      ) : (
        label
      )}
    </button>
  );
}
