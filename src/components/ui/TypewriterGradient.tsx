import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "./typewriter-gradient.css";

type TypewriterGradientProps = {
  text: string;
  direction?: "ltr" | "rtl";
  speed?: number;
  startDelay?: number;
  changeDelay?: number;
  colors?: string[];
  erase?: boolean;
  eraseSpeed?: number;
  onErased?: () => void;
};

export function TypewriterGradient({
  text,
  direction,
  speed = 90,
  startDelay = 400,
  changeDelay = 0,
  colors = ["#F5F5F5", "#C6F432", "#A1A1AA", "#F5F5F5"],
  erase = false,
  eraseSpeed = 35,
  onErased,
}: TypewriterGradientProps) {
  const [shown, setShown] = useState(text);
  const [count, setCount] = useState(0);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const wrapWidthRef = useRef<number | null>(null);
  const widthAnimationRef = useRef<Animation | null>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const caretPositionRef = useRef<{
    direction: "ltr" | "rtl";
    left: number;
  } | null>(null);
  const caretAnimationRef = useRef<Animation | null>(null);
  const [caretMoving, setCaretMoving] = useState(false);
  const countRef = useRef(count);
  countRef.current = count;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const onErasedRef = useRef(onErased);
  onErasedRef.current = onErased;

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const width = wrap.getBoundingClientRect().width;
    const previousWidth = wrapWidthRef.current;
    wrapWidthRef.current = width;
    if (
      previousWidth === null ||
      Math.abs(previousWidth - width) < 0.5 ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      typeof wrap.animate !== "function"
    ) {
      return;
    }

    widthAnimationRef.current?.cancel();
    const animation = wrap.animate(
      [{ width: `${previousWidth}px` }, { width: `${width}px` }],
      {
        duration: 500,
        easing: "cubic-bezier(0.65, 0, 0.35, 1)",
        fill: "both",
      },
    );
    widthAnimationRef.current = animation;
    animation.onfinish = () => {
      if (widthAnimationRef.current !== animation) return;
      animation.cancel();
      widthAnimationRef.current = null;
      wrapWidthRef.current = wrap.getBoundingClientRect().width;
    };
  }, [shown]);

  useLayoutEffect(() => {
    const caret = caretRef.current;
    if (!caret || !direction) return;

    const left = caret.getBoundingClientRect().left;
    const previous = caretPositionRef.current;
    caretPositionRef.current = { direction, left };
    if (
      !previous ||
      previous.direction === direction ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      typeof caret.animate !== "function"
    ) {
      return;
    }

    caretAnimationRef.current?.cancel();
    setCaretMoving(true);
    const animation = caret.animate(
      [
        { transform: `translateX(${previous.left - left}px)` },
        { transform: "translateX(0px)" },
      ],
      {
        duration: 500,
        easing: "cubic-bezier(0.65, 0, 0.35, 1)",
        fill: "both",
      },
    );
    caretAnimationRef.current = animation;
    animation.onfinish = () => {
      if (caretAnimationRef.current !== animation) return;
      animation.cancel();
      caretAnimationRef.current = null;
      caretPositionRef.current = {
        direction,
        left: caret.getBoundingClientRect().left,
      };
      setCaretMoving(false);
    };
  }, [direction, count, shown]);

  useEffect(
    () => () => {
      widthAnimationRef.current?.cancel();
      caretAnimationRef.current?.cancel();
    },
    [],
  );

  useEffect(() => {
    if (erase) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(text);
      setCount(text.length);
      return;
    }

    let timer: number | undefined;
    const typeIn = () => {
      let index = countRef.current;
      const typeNext = () => {
        if (index >= text.length) return;
        timer = window.setTimeout(() => {
          index += 1;
          setCount(index);
          typeNext();
        }, speed);
      };
      typeNext();
    };
    const eraseOut = () => {
      let remaining = countRef.current;
      const eraseNext = () => {
        if (remaining <= 0) {
          setShown(text);
          timer = window.setTimeout(typeIn, 200);
          return;
        }
        timer = window.setTimeout(() => {
          remaining -= 1;
          setCount(remaining);
          eraseNext();
        }, eraseSpeed);
      };
      eraseNext();
    };

    if (shownRef.current === text) {
      timer = window.setTimeout(typeIn, startDelay);
    } else {
      timer = window.setTimeout(eraseOut, changeDelay);
    }
    return () => window.clearTimeout(timer);
  }, [text, speed, startDelay, changeDelay, eraseSpeed, erase]);

  useEffect(() => {
    if (!erase) return;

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
    <span ref={wrapRef} className="tw-wrap" dir={direction}>
      <span className="sr-only">{text}</span>
      <span className="tw-ghost" aria-hidden="true">{shown}</span>
      <span className="tw-live" aria-hidden="true">
        <span
          className="tw-gradient"
          style={{ backgroundImage: `linear-gradient(90deg, ${colors.join(", ")})` }}
        >
          {shown.slice(0, count)}
        </span>
        <span
          ref={caretRef}
          className={`tw-caret${erase ? " tw-caret--solid" : ""}${caretMoving ? " tw-caret--moving" : ""}`}
        />
      </span>
    </span>
  );
}
