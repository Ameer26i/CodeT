import { useI18n } from '../../i18n';

export function PageHeader({ title, desc }: { title: string; desc: string }) {
  const { t } = useI18n();
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted">{desc}</p>
      </div>
      <span title={t('demo.note')} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted">
        <span aria-hidden className="size-1.5 rounded-full bg-accent" />
        {t('demo.badge')}
      </span>
    </div>
  );
}
