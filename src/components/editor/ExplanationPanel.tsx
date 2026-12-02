import { Info, TriangleAlert } from 'lucide-react';
import { EmptyState } from '../feedback/States';

interface Props { title?: string; items: string[]; empty: { title: string; body?: string }; tone?: 'info' | 'warn'; dir?: 'ltr' | 'rtl' }

export function ExplanationPanel({ title, items, empty, tone = 'info', dir }: Props) {
  const Icon = tone === 'warn' ? TriangleAlert : Info;
  return (
    <section dir={dir} className="rounded-xl border border-line bg-surface p-4">
      {title && <h2 className="mb-3 text-sm font-semibold">{title}</h2>}
      {items.length > 0 ? (
        <ul className="space-y-2">
          {items.map((s, i) => (
            <li key={i} className="flex gap-2 text-sm leading-6">
              <Icon className={`mt-1 size-4 shrink-0 ${tone === 'warn' ? 'text-warning' : 'text-muted'}`} aria-hidden />
              {s}
            </li>
          ))}
        </ul>
      ) : <EmptyState title={empty.title} body={empty.body} />}
    </section>
  );
}
