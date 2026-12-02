import { CircleAlert, FileCode, LoaderCircle, type LucideIcon } from 'lucide-react';
import { useI18n } from '../../i18n';

export function LoadingState({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div role="status" className="flex h-full min-h-24 items-center justify-center gap-2 text-sm text-muted">
      <LoaderCircle className="size-4 animate-spin text-fg" aria-hidden />
      {label ?? t('st.loading')}
    </div>
  );
}

export function EmptyState({ title, body, icon: Icon = FileCode }: { title: string; body?: string; icon?: LucideIcon }) {
  return (
    <div className="flex flex-col items-center gap-1 px-4 py-6 text-center">
      <Icon className="mb-1 size-6 text-muted" aria-hidden />
      <p className="text-sm font-medium">{title}</p>
      {body && <p className="text-sm text-muted">{body}</p>}
    </div>
  );
}

export function ErrorMessage({ message }: { message: string }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-fg">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
      {message}
    </div>
  );
}
