import { Check, Copy, Download } from 'lucide-react';
import { useI18n } from '../../i18n';
import { getLang, type LangId } from '../../data/languages';
import { useCopy } from '../../hooks/useCopy';
import { downloadText } from '../../utils/download';
import { EmptyState } from '../feedback/States';
import { CodePanel } from './CodePanel';

interface Props { title: string; lang: LangId; value: string; emptyTitle: string; emptyBody?: string; filename: string; height?: string }

export function ResultPanel({ title, lang, value, emptyTitle, emptyBody, filename, height }: Props) {
  const { t } = useI18n();
  const { copied, copy } = useCopy();
  const has = value.trim().length > 0;
  return (
    <CodePanel title={title} lang={lang} value={value} readOnly height={height}
      empty={<EmptyState title={emptyTitle} body={emptyBody} />}
      actions={[
        { key: 'copy', label: copied ? t('a.copied') : t('a.copy'), icon: copied ? Check : Copy, onClick: () => void copy(value), disabled: !has, tone: copied ? 'success' : undefined },
        { key: 'download', label: t('a.download'), icon: Download, onClick: () => downloadText(value, `${filename}.${getLang(lang).ext}`), disabled: !has },
      ]} />
  );
}
