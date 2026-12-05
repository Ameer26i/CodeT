import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  animate,
  motion,
  motionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from 'motion/react';
import './JellyTabs.css';

interface JellyTab<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

interface Props<T extends string> {
  items: readonly JellyTab<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  dir: 'ltr' | 'rtl';
  chipColor: string;
  activeColor: string;
  textColor: string;
  activeTextColor: string;
  className?: string;
}

type MotionTransform = {
  x: MotionValue<number>;
  sx: MotionValue<number>;
  sy: MotionValue<number>;
};

type ChipProps = {
  mv: MotionTransform;
  children: ReactNode;
  type: 'button';
  role: 'tab';
  'aria-selected': boolean;
  tabIndex: number;
  className: string;
  'data-on': string;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
};

const Chip = forwardRef<HTMLButtonElement, ChipProps>(function Chip(
  { mv, children, ...rest },
  ref,
) {
  const transform = useTransform(
    () => `translateX(${mv.x.get()}px) scale(${mv.sx.get()}, ${mv.sy.get()})`,
  );
  return (
    <motion.button ref={ref} style={{ transform }} {...rest}>
      {children}
    </motion.button>
  );
});

const spring = (stiffness: number, mass: number, bounce: number) => ({
  type: 'spring' as const,
  stiffness,
  damping: 2 * Math.sqrt(stiffness * mass) * (1 - bounce),
  mass,
});

export function JellyTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  dir,
  chipColor,
  activeColor,
  textColor,
  activeTextColor,
  className = '',
}: Props<T>) {
  const groupRef = useRef<HTMLDivElement>(null);
  const chipRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const widths = useRef<number[]>([]);
  const mvs = useRef<MotionTransform[]>([]);
  const reduce = useReducedMotion();
  const at = Math.max(
    0,
    items.findIndex((item) => item.value === value),
  );
  const applied = useRef(at);
  const itemsKey = items.map((item) => item.value).join('|');

  const mvFor = (index: number) => {
    let mv = mvs.current[index];
    if (!mv) {
      mv = {
        x: motionValue(0),
        sx: motionValue(1),
        sy: motionValue(1),
      };
      mvs.current[index] = mv;
    }
    return mv;
  };

  const apply = (selected: number, instant: boolean) => {
    const group = groupRef.current;
    const rtl = group ? getComputedStyle(group).direction === 'rtl' : false;
    const push = ((widths.current[selected] ?? 0) * 0.2) / 2 + 6;

    for (let index = 0; index < items.length; index++) {
      const mv = mvFor(index);
      const active = index === selected;
      const distance = Math.abs(index - selected);
      const side = Math.sign(index - selected) * (rtl ? -1 : 1);
      const x = side * push;
      const scale = active ? 1.2 : 0.95;

      if (instant || reduce) {
        mv.x.jump(x);
        mv.sx.jump(scale);
        mv.sy.jump(scale);
        continue;
      }

      const stiffness = 580 * (1 - 0.12 * Math.min(distance, 3));
      const delay = (distance * 22) / 1000;
      animate(mv.x, x, {
        ...spring(stiffness, 0.9, 0.25),
        delay,
      });
      animate(mv.sx, scale, {
        ...spring(stiffness * 1.24, 0.8, 0.55),
        delay,
      });
      animate(mv.sy, scale, {
        ...spring(stiffness * 0.86, 0.95, 0.25),
        delay: delay + 0.05,
      });
    }
  };

  const measure = () => {
    const group = groupRef.current;
    if (!group) return;
    widths.current = chipRefs.current.map(
      (element) => element?.offsetWidth ?? 0,
    );
    const chipHeight = chipRefs.current[0]?.offsetHeight ?? 0;
    const maxWidth = Math.max(0, ...widths.current);
    group.style.setProperty(
      '--jr-pad-x',
      `${Math.ceil((maxWidth * 0.2 * 1.3) / 2 + 6) + 2}px`,
    );
    group.style.setProperty(
      '--jr-pad-y',
      `${Math.ceil((chipHeight * 0.2) / 2) + 2}px`,
    );
  };

  useLayoutEffect(() => {
    const settle = () => {
      measure();
      apply(applied.current, true);
    };
    settle();
    const observer = new ResizeObserver(settle);
    if (groupRef.current) observer.observe(groupRef.current);
    document.fonts?.ready.then(settle);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey]);

  useEffect(() => {
    if (applied.current === at) return;
    applied.current = at;
    apply(at, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);

  useEffect(
    () => () => {
      mvs.current.forEach((mv) => {
        mv.x.destroy();
        mv.sx.destroy();
        mv.sy.destroy();
      });
    },
    [],
  );

  const stepFrom = (index: number, direction: number) =>
    (index + direction + items.length) % items.length;

  const commit = (index: number) => {
    if (index === at || !items[index]) return;
    onChange(items[index].value);
  };

  const style = {
    '--jr-chip': chipColor,
    '--jr-active': activeColor,
    '--jr-text': textColor,
    '--jr-active-text': activeTextColor,
  } as CSSProperties;

  return (
    <div
      ref={groupRef}
      role="tablist"
      aria-label={ariaLabel}
      dir={dir}
      className={`jelly-tabs${className ? ` ${className}` : ''}`}
      style={style}
    >
      {items.map((item, index) => (
        <Chip
          key={item.value}
          mv={mvFor(index)}
          ref={(element) => {
            chipRefs.current[index] = element;
          }}
          type="button"
          role="tab"
          aria-selected={index === at}
          tabIndex={index === at ? 0 : -1}
          className="jelly-tabs__chip"
          data-on={index === at ? 'true' : 'false'}
          onClick={() => commit(index)}
          onKeyDown={(event) => {
            let next: number | null = null;
            if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
              next = stepFrom(index, dir === 'rtl' ? -1 : 1);
            } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
              next = stepFrom(index, dir === 'rtl' ? 1 : -1);
            } else if (event.key === 'Home') {
              next = 0;
            } else if (event.key === 'End') {
              next = items.length - 1;
            }
            if (next === null) return;
            event.preventDefault();
            commit(next);
            chipRefs.current[next]?.focus();
          }}
        >
          <span className="jelly-tabs__skin">
            {item.icon && (
              <span className="jelly-tabs__icon" aria-hidden>
                {item.icon}
              </span>
            )}
            <span>{item.label}</span>
          </span>
        </Chip>
      ))}
    </div>
  );
}
