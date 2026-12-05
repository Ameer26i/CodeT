import { useEffect, useState } from 'react';
import ThoughtLine from './ThoughtLine';

type Props = {
  loading: boolean;
  steps: string[];
  label: string;
  doneLabel: string;
  interval?: number;
};

export function AiProgress({
  loading,
  steps,
  label,
  doneLabel,
  interval = 1500,
}: Props) {
  const [shown, setShown] = useState(1);

  useEffect(() => {
    if (!loading) return;
    setShown(1);
    const id = setInterval(
      () => setShown((n) => Math.min(n + 1, steps.length)),
      interval,
    );
    return () => clearInterval(id);
  }, [loading, steps.length, interval]);

  return (
    <ThoughtLine
      working={loading}
      label={label}
      doneLabel={doneLabel}
      steps={loading ? steps.slice(0, shown) : steps}
      glyph="sparkle"
      fontSize={14}
    />
  );
}
