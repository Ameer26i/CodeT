import {
  Fragment,
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { loader } from '@monaco-editor/react';
import { useTheme } from '../../theme/ThemeContext';
import {
  defineMonacoLanguages,
  defineMonacoThemes,
} from '../../theme/monacoThemes';
import './Animated.css';

interface Props {
  code: string;
  language: string; // نفس معرّف اللغة اللي يستخدمه المحرر (to)
  speed?: number; // ms للحرف العادي (المسافات والأسطر الجديدة تختلف تلقائياً)
  maxDuration?: number; // الكود الطويل يتسرّع تلقائياً حتى ما يتعدى هالمدة
  className?: string;
  onDone?: () => void;
}

interface Token {
  cls: string;
  text: string;
  chars: string[];
}
interface Data {
  lines: Token[][];
  starts: number[];
  lens: number[];
  total: number;
}

const GLOW_MS = 1800;

const token = (text: string, cls = ''): Token => ({
  cls,
  text,
  chars: Array.from(text),
});

// يلوّن الكود بنفس ألوان Monaco ويرجعه أسطر وكلمات (tokens)
async function highlight(
  code: string,
  language: string,
  theme: string,
): Promise<Token[][]> {
  try {
    const monaco = await loader.init();
    defineMonacoThemes(monaco);
    defineMonacoLanguages(monaco);
    monaco.editor.setTheme(theme);
    const html = await monaco.editor.colorize(code, language, { tabSize: 2 });
    const tpl = document.createElement('template');
    tpl.innerHTML = html;

    const lines: Token[][] = [];
    let cur: Token[] = [];
    const add = (raw: string | null, cls: string) => {
      const text = (raw ?? '').replace(/\u00a0/g, ' ');
      if (text) cur.push(token(text, cls));
    };
    const walk = (node: Node) => {
      if (node.nodeName === 'BR') {
        lines.push(cur);
        cur = [];
        return;
      }
      if (node instanceof HTMLElement && node.className.includes('mtk')) {
        add(node.textContent, node.className);
        return;
      }
      if (node.nodeType === Node.TEXT_NODE) {
        add(node.textContent, '');
        return;
      }
      node.childNodes.forEach(walk);
    };
    tpl.content.childNodes.forEach(walk);
    lines.push(cur);
    return lines;
  } catch {
    return code.split(/\r\n|\r|\n/).map((l) => (l ? [token(l)] : []));
  }
}

/* ---------- إيقاع الكتابة: كل حرف له وزن (وقت) حسب نوعه ---------- */
const weight = (ch: string, lead: boolean, i: number) => {
  let w = 1;
  if (ch === ' ' || ch === '\t')
    w = lead ? 0.06 : 0.45; // المسافات البادئة تطلع تقريباً فوراً
  else if (ch === '\n')
    w = 2.2; // وقفة صغيرة عند السطر الجديد
  else if ('{};,'.includes(ch)) w = 1.7; // وقفة خفيفة عند الفواصل
  const jitter = 0.8 + 0.4 * Math.abs(Math.sin(i * 12.9898)); // تفاوت بسيط مثل الكتابة البشرية
  const ramp = i < 10 ? 1 + (10 - i) * 0.12 : 1; // أول حروف أبطأ شوية
  return w * jitter * ramp;
};

// وقت ظهور كل حرف (ms). إذا طال الكود نضغط الوقت كله ليصير ≤ maxDuration
function buildTimes(lines: Token[][], speed: number, maxDuration: number) {
  const times: number[] = [];
  let t = 0;
  const push = (w: number) => {
    times.push(t);
    t += w * speed;
  };
  lines.forEach((tokens, li) => {
    let lead = true;
    for (const tk of tokens) {
      for (const ch of tk.chars) {
        if (lead && ch !== ' ' && ch !== '\t') lead = false;
        push(weight(ch, lead, times.length));
      }
    }
    if (li < lines.length - 1) push(weight('\n', false, times.length));
  });
  const scale = t > maxDuration ? maxDuration / t : 1;
  return scale === 1 ? times : times.map((x) => x * scale);
}

const lowerBound = (arr: number[], x: number) => {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};

const SettledLine = memo(function SettledLine({
  tokens,
  newline,
}: {
  tokens: Token[];
  newline: boolean;
}) {
  return (
    <>
      {tokens.map((t, i) => (
        <span key={i} className={t.cls || undefined}>
          {t.text}
        </span>
      ))}
      {newline ? '\n' : null}
    </>
  );
});

function renderActive(
  li: number,
  tokens: Token[],
  start: number,
  end: number,
  newline: boolean,
  count: number,
  winStart: number,
) {
  const out: ReactNode[] = [];
  let pos = start;
  for (let ti = 0; ti < tokens.length; ti++) {
    const t = tokens[ti];
    const shown = Math.min(pos + t.chars.length, count) - pos;
    if (shown <= 0) break;
    const settledN = Math.max(0, Math.min(shown, winStart - pos));
    if (settledN > 0) {
      out.push(
        <span key={`s${ti}`} className={t.cls || undefined}>
          {t.chars.slice(0, settledN).join('')}
        </span>,
      );
    }
    for (let k = settledN; k < shown; k++) {
      out.push(
        <span key={`g${pos + k}`} className={`${t.cls} animated-char`}>
          {t.chars[k]}
        </span>,
      );
    }
    pos += t.chars.length;
  }
  if (newline && count > end) out.push('\n');
  return <Fragment key={li}>{out}</Fragment>;
}

export function AnimatedCode({
  code,
  language,
  speed = 20,
  maxDuration = 9000,
  className = '',
  onDone,
}: Props) {
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { theme: appTheme } = useTheme();
  const monacoTheme = appTheme === 'dark' ? 'ct-dark' : 'ct-light';
  const [data, setData] = useState<Data | null>(null);
  // count = كم حرف ظاهر، t = الوقت (ms) من بداية الكتابة
  const [pos, setPos] = useState({ count: 0, t: 0 });
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const boxRef = useRef<HTMLDivElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const target = useRef({ top: 0, left: 0 }); // مكان السكرول المطلوب (يوصله بنعومة)
  const kickRef = useRef<() => void>(() => {});

  const times = useMemo(
    () => (data ? buildTimes(data.lines, speed, maxDuration) : null),
    [data, speed, maxDuration],
  );

  // 1) تلوين الكود
  useEffect(() => {
    let cancelled = false;
    setData(null);
    setPos({ count: 0, t: 0 });
    target.current = { top: 0, left: 0 };
    boxRef.current?.scrollTo(0, 0);
    void highlight(code, language, monacoTheme).then((lines) => {
      if (cancelled) return;
      const starts: number[] = [];
      const lens: number[] = [];
      let p = 0;
      lines.forEach((tokens, i) => {
        const len = tokens.reduce((s, t) => s + t.chars.length, 0);
        starts.push(p);
        lens.push(len);
        p += len + (i < lines.length - 1 ? 1 : 0);
      });
      setData({ lines, starts, lens, total: p });
    });
    return () => {
      cancelled = true;
    };
  }, [code, language, monacoTheme]);

  // 2) الكتابة
  useEffect(() => {
    if (!data || !times) return;
    const total = data.total;
    if (reduced || total === 0) {
      setPos({ count: total, t: Number.MAX_SAFE_INTEGER });
      doneRef.current?.();
      return;
    }
    const t0 = performance.now();
    let n = 0;
    let raf = 0;
    let timer = 0;
    const tick = (now: number) => {
      const elapsed = now - t0;
      while (n < total && times[n] <= elapsed) n++;
      setPos((p) => (p.count === n ? p : { count: n, t: elapsed }));
      if (n < total) raf = requestAnimationFrame(tick);
      // ننتظر يخلص توهج آخر الحروف قبل ما نبدّل للمحرر
      else timer = window.setTimeout(() => doneRef.current?.(), GLOW_MS);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [data, times, reduced]);

  // 3) نحدد وين لازم ينزل الصندوق (حسب مكان المؤشر)
  useLayoutEffect(() => {
    const box = boxRef.current;
    const caret = caretRef.current;
    if (!box || !caret) return;
    const b = box.getBoundingClientRect();
    const c = caret.getBoundingClientRect();
    const gutterW = gutterRef.current?.offsetWidth ?? 0;
    const tg = target.current;
    if (c.bottom > b.bottom - 16)
      tg.top = box.scrollTop + (c.bottom - b.bottom + 16);
    if (c.right > b.right - 24)
      tg.left = box.scrollLeft + (c.right - b.right + 24);
    else if (c.left < b.left + gutterW + 8)
      tg.left = Math.max(0, box.scrollLeft - (b.left + gutterW + 8 - c.left));
    kickRef.current();
  }, [pos.count]);

  // 4) السكرول يوصل للمكان المطلوب بحركة ناعمة (مو قفزات)
  useEffect(() => {
    let raf = 0;
    const move = (cur: number, to: number) => {
      const d = to - cur;
      if (Math.abs(d) < 1) return to;
      const step = d * 0.18;
      return cur + (Math.abs(step) < 1 ? Math.sign(d) : step);
    };
    const frame = () => {
      raf = 0;
      const box = boxRef.current;
      if (!box) return;
      const prevTop = box.scrollTop;
      const prevLeft = box.scrollLeft;
      box.scrollTop = move(prevTop, target.current.top);
      box.scrollLeft = move(prevLeft, target.current.left);
      // نكمل بس إذا تحرك فعلاً (يغطي حالة الهدف أبعد من آخر نقطة ممكنة)
      if (box.scrollTop !== prevTop || box.scrollLeft !== prevLeft) {
        raf = requestAnimationFrame(frame);
      }
    };
    kickRef.current = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    return () => {
      cancelAnimationFrame(raf);
      kickRef.current = () => {};
    };
  }, []);

  const count = pos.count;
  // الحروف اللي مر عليها أكثر من مدة التوهج تصير نص عادي
  const winStart =
    times && count > 0 ? lowerBound(times, pos.t - GLOW_MS - 60) : 0;
  const nodes: ReactNode[] = [];
  let visible = 1;

  if (data) {
    const { lines, starts, lens } = data;
    for (let li = 0; li < lines.length; li++) {
      const start = starts[li];
      if (count < start) break;
      visible = li + 1;
      const end = start + lens[li];
      const newline = li < lines.length - 1;
      if (end <= winStart && (!newline || count > end)) {
        nodes.push(
          <SettledLine key={li} tokens={lines[li]} newline={newline} />,
        );
      } else {
        nodes.push(
          renderActive(li, lines[li], start, end, newline, count, winStart),
        );
      }
    }
  }

  const numbers = Array.from({ length: visible }, (_, i) => i + 1).join('\n');

  return (
    <div
      ref={boxRef}
      dir="ltr"
      className={`overflow-auto rounded-xl border border-line bg-surface font-mono text-fg ${className}`}
      style={{
        fontSize: 14,
        lineHeight: /Mac/i.test(navigator.platform) ? '21px' : '19px',
      }}
    >
      <div className="flex min-h-full w-max min-w-full">
        <div
          ref={gutterRef}
          aria-hidden
          className="sticky left-0 z-10 select-none whitespace-pre bg-surface py-3 ps-4 pe-3 text-right text-muted"
        >
          {numbers}
        </div>
        <pre className="m-0 flex-1 py-3 pe-4" style={{ tabSize: 4 }}>
          {nodes}
          {data && count < data.total && (
            <span ref={caretRef} className="animated-caret" aria-hidden />
          )}
        </pre>
      </div>
    </div>
  );
}
