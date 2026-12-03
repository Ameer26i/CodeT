import { Check, Copy, Download, Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n';
import { getLang, type LangId } from '../../data/languages';
import { useCopy } from '../../hooks/useCopy';
import { downloadText } from '../../utils/download';
import { EmptyState } from '../feedback/States';
import { CodePanel } from './CodePanel';

interface Props { title: string; lang: LangId; value: string; emptyTitle: string; emptyBody?: string; filename: string; height?: string; ext?: string; editorLanguage?: string; autoScrollToEnd?: boolean; onClear?: () => void }

export function ResultPanel({ title, lang, value, emptyTitle, emptyBody, filename, height, ext, editorLanguage, autoScrollToEnd, onClear }: Props) {
  const { t } = useI18n();
  const { copied, copy } = useCopy();
  const has = value.trim().length > 0;
  return (
    <CodePanel title={title} lang={lang} value={value} readOnly height={height} editorLanguage={editorLanguage} autoScrollToEnd={autoScrollToEnd}
      empty={<EmptyState title={emptyTitle} body={emptyBody} />}
      actions={[
        { key: 'copy', label: copied ? t('a.copied') : t('a.copy'), icon: copied ? Check : Copy, onClick: () => void copy(value), disabled: !has, tone: copied ? 'success' : undefined },
        { key: 'download', label: t('a.download'), icon: Download, onClick: () => downloadText(value, `${filename}.${ext ?? getLang(lang).ext}`), disabled: !has },
        ...(onClear ? [{ key: 'clear-output', label: t('ed.clearOutput'), icon: Trash2, onClick: onClear, disabled: !has }] : []),
      ]} />
  );
}
