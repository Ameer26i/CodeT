import { useEffect, useRef, useState } from "react";
import "./typewriter-gradient.css";

type TypewriterGradientProps = {
  text: string;
  speed?: number;
  startDelay?: number;
  colors?: string[];
  erase?: boolean;
  eraseSpeed?: number;
  onErased?: () => void;
};

let played = false;

export function TypewriterGradient({
  text,
  speed = 90,
  startDelay = 400,
  colors = ["#F5F5F5", "#C6F432", "#A1A1AA", "#F5F5F5"],
  erase = false,
  eraseSpeed = 35,
  onErased,
}: TypewriterGradientProps) {
  const [count, setCount] = useState(played ? text.length : 0);
  const countRef = useRef(count);
  countRef.current = count;
  const onErasedRef = useRef(onErased);
  onErasedRef.current = onErased;

  useEffect(() => {
    if (erase) return;

    if (played) {
      setCount(text.length);
      return;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      played = true;
      setCount(text.length);
      return;
    }

    let index = 0;
    let timer: number | undefined;
    const typeNext = () => {
      if (index >= text.length) {
        played = true;
        return;
      }
      timer = window.setTimeout(() => {
        index += 1;
        setCount(index);
        typeNext();
      }, speed);
    };

    timer = window.setTimeout(typeNext, startDelay);
    return () => window.clearTimeout(timer);
  }, [text, speed, startDelay, erase]);

  useEffect(() => {
    if (!erase) return;
    played = true;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCount(0);
      onErasedRef.current?.();
      return;
    }

    let remaining = countRef.current;
    let timer: number | undefined;
    const step = () => {
      if (remaining <= 0) {
        timer = window.setTimeout(() => onErasedRef.current?.(), 150);
        return;
      }
      timer = window.setTimeout(() => {
        remaining -= 1;
        setCount(remaining);
        step();
      }, eraseSpeed);
    };
    step();
    return () => window.clearTimeout(timer);
  }, [erase, eraseSpeed]);

  return (
    <span className="tw-wrap">
      <span className="sr-only">{text}</span>
      <span className="tw-ghost" aria-hidden="true">{text}</span>
      <span className="tw-live" aria-hidden="true">
        <span
          className="tw-gradient"
          style={{ backgroundImage: `linear-gradient(90deg, ${colors.join(", ")})` }}
        >
          {text.slice(0, count)}
        </span>
        <span className={`tw-caret${erase ? " tw-caret--solid" : ""}`} />
      </span>
    </span>
  );
}
