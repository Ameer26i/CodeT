import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { gsap } from 'gsap';

type Props = {
  open: boolean;
  onClose: () => void;
  header?: ReactNode; // ثابت، ما ينعمل له stagger
  children: ReactNode; // كل child مباشر ينعمل له stagger
  side?: 'left' | 'right';
  colors?: string[]; // ألوان الطبقات (آخر لون قبل البانل)
  width?: string;
};

export default function StaggeredPanel({
  open,
  onClose,
  header,
  children,
  side = 'right',
  colors = ['#303136', '#A8D927'],
  width = 'clamp(300px, 34vw, 440px)',
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const tlRef = useRef<gsap.core.Animation | null>(null);
  const off = side === 'right' ? 100 : -100;

  const getLayers = () =>
    gsap.utils.toArray<HTMLElement>('.sp-layer', wrapRef.current);

  // الوضع الابتدائي: كلشي برا الشاشة
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    gsap.set([...getLayers(), panel], { xPercent: off });
  }, [off]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const layers = getLayers();
    tlRef.current?.kill();

    if (open) {
      const items = Array.from(contentRef.current?.children ?? []);
      gsap.set(items, { y: 30, opacity: 0 });

      const tl = gsap.timeline();
      layers.forEach((l, i) =>
        tl.to(l, { xPercent: 0, duration: 0.5, ease: 'power4.out' }, i * 0.07),
      );
      const t0 = layers.length * 0.07 + 0.08;
      tl.to(panel, { xPercent: 0, duration: 0.65, ease: 'power4.out' }, t0);
      tl.to(
        items,
        { y: 0, opacity: 1, duration: 0.7, ease: 'power3.out', stagger: 0.09 },
        t0 + 0.15,
      );
      tlRef.current = tl;
    } else {
      tlRef.current = gsap.to([...layers, panel], {
        xPercent: off,
        duration: 0.32,
        ease: 'power3.in',
        overwrite: 'auto',
      });
    }
  }, [open, off]);

  // Escape يسكّر
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const pos = side === 'right' ? 'right-0' : 'left-0';

  return (
    <div
      ref={wrapRef}
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      {colors.map((c, i) => (
        <div
          key={i}
          className={`sp-layer absolute top-0 ${pos} h-full`}
          style={{ width, background: c }}
          aria-hidden
        />
      ))}
      <aside
        ref={panelRef}
        aria-hidden={!open}
        className={`absolute top-0 ${pos} flex h-full flex-col border-white/10 bg-[#0b0b0d] text-zinc-100 ${
          open ? 'pointer-events-auto' : 'pointer-events-none'
        } ${side === 'right' ? 'border-s' : 'border-e'}`}
        style={{ width }}
      >
        {header && (
          <div className="border-b border-white/10 px-4 py-3">{header}</div>
        )}
        <div
          ref={contentRef}
          className="flex flex-1 flex-col gap-3 overflow-y-auto p-4"
        >
          {children}
        </div>
      </aside>
    </div>
  );
}
