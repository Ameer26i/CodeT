import { Check, Copy, FileCode, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n';
import { SAMPLES } from '../data/samples';
import type { LangId } from '../data/languages';
import type { ToolbarAction } from '../components/editor/EditorToolbar';
import { useCopy } from './useCopy';

interface Options { value: string; lang: LangId; onChange: (v: string) => void; onClear: () => void }

export function useSourceActions({ value, lang, onChange, onClear }: Options): ToolbarAction[] {
  const { t } = useI18n();
  const { copied, copy } = useCopy();
  return [
    { key: 'copy', label: copied ? t('a.copied') : t('a.copy'), icon: copied ? Check : Copy, onClick: () => void copy(value), disabled: !value, tone: copied ? 'success' : undefined },
    { key: 'clear', label: t('a.clear'), icon: Trash2, onClick: onClear, disabled: !value },
    { key: 'sample', label: t('a.sample'), icon: FileCode, onClick: () => onChange(SAMPLES[lang]) },
  ];
}
