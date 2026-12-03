import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

type SlotTextProps = {
  value: string;
  adornment?: ReactNode;
  spins?: number;
  duration?: number;
};

const LINE = '1.5em';

// اتجاه السطر يتحدد من كلمته نفسها مو من اتجاه الصفحة
const dirOf = (text: string) => (/[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr');

export function SlotText({
  value,
  adornment,
  spins = 3,
  duration = 800,
}: SlotTextProps) {
  const [reel, setReel] = useState<string[]>([value]);
  const [width, setWidth] = useState<number>();
  const stripRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const currentRef = useRef(value);

  useLayoutEffect(() => {
    if (measureRef.current) setWidth(measureRef.current.offsetWidth);
  }, [value]);

  useLayoutEffect(() => {
    if (value === currentRef.current) return;
    const previous = currentRef.current;
    currentRef.current = value;
    const fillers = Array.from({ length: spins }, (_, index) =>
      (spins - 1 - index) % 2 === 0 ? previous : value,
    );
    setReel([previous, ...fillers, value]);
  }, [value, spins]);

  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (!strip || reel.length < 2) return;
    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      typeof strip.animate !== 'function'
    ) {
      setReel([currentRef.current]);
      return;
    }

    const animation = strip.animate(
      [
        { transform: 'translateY(0)' },
        { transform: `translateY(-${100 - 100 / reel.length}%)` },
      ],
      {
        duration,
        easing: 'cubic-bezier(0.3, 1.2, 0.5, 1)',
        fill: 'forwards',
      },
    );
    animation.onfinish = () => {
      strip.style.transform = 'translateY(0)';
      setReel([currentRef.current]);
    };
    return () => animation.cancel();
  }, [reel, duration]);

  return (
    <span
      style={{
        position: 'relative',
        display: 'inline-block',
        verticalAlign: 'middle',
        height: LINE,
        width,
        overflow: 'hidden',
        transition: `width ${duration}ms cubic-bezier(0.65, 0, 0.35, 1)`,
        WebkitMaskImage:
          'linear-gradient(to bottom, transparent, #000 25%, #000 75%, transparent)',
        maskImage:
          'linear-gradient(to bottom, transparent, #000 25%, #000 75%, transparent)',
      }}
    >
      <span
        ref={measureRef}
        aria-hidden
        dir={dirOf(value)}
        style={{
          position: 'absolute',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.375rem',
          visibility: 'hidden',
          whiteSpace: 'nowrap',
          pointerEvents: 'none',
        }}
      >
        {adornment}
        {value}
      </span>
      <span ref={stripRef} style={{ display: 'block' }}>
        {reel.map((word, index) => (
          <span
            key={index}
            dir={dirOf(word)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.375rem',
              height: LINE,
              lineHeight: LINE,
              whiteSpace: 'nowrap',
            }}
          >
            {adornment}
            {word}
          </span>
        ))}
      </span>
    </span>
  );
}
