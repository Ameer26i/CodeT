import { useEffect, useRef, useState, type ElementType } from 'react';
import './Animated.css';

interface Props {
  text: string;
  speed?: number; // ms لكل حرف
  maxDuration?: number; // أقصى مدة كلية (النصوص الطويلة تتسرّع تلقائياً)
  as?: ElementType;
  dir?: 'ltr' | 'rtl' | 'auto';
  className?: string;
  onDone?: () => void;
}

const GLOW_MS = 1800;

export function Animated({
  text,
  speed = 40,
  maxDuration = 12000,
  as: Tag = 'span',
  dir,
  className = '',
  onDone,
}: Props) {
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [count, setCount] = useState(reduced ? text.length : 0);
  const countRef = useRef(count);
  const prevText = useRef(reduced ? text : '');
  const msRef = useRef(speed);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    // نفس النص أو نص يكمل القديم (streaming) = يكمل من مكانه، غير هيج يبدأ من الصفر
    const from = text.startsWith(prevText.current)
      ? Math.min(countRef.current, prevText.current.length)
      : 0;
    prevText.current = text;

    const remaining = text.length - from;
    if (reduced || remaining <= 0) {
      countRef.current = text.length;
      setCount(text.length);
      return;
    }

    const ms = Math.min(speed, maxDuration / remaining);
    msRef.current = ms;
    const t0 = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const n = Math.min(text.length, from + Math.floor((now - t0) / ms));
      if (n !== countRef.current) {
        countRef.current = n;
        setCount(n);
      }
      if (n < text.length) raf = requestAnimationFrame(tick);
      else doneRef.current?.();
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, speed, maxDuration, reduced]);

  // الحروف القديمة تصير نص عادي، بس آخر نافذة صغيرة تبقى spans عليها التوهج
  const win = Math.ceil(GLOW_MS / msRef.current) + 8;
  const settledEnd = Math.max(0, count - win);
  const settled = text.slice(0, settledEnd);
  const recent = Array.from(text.slice(settledEnd, count));

  return (
    <Tag dir={dir} className={className} style={{ whiteSpace: 'pre-wrap' }}>
      {settled}
      {recent.map((ch, i) => (
        <span key={settledEnd + i} className="animated-char">
          {ch}
        </span>
      ))}
      {count < text.length && <span className="animated-caret" aria-hidden />}
    </Tag>
  );
}

export default Animated;
