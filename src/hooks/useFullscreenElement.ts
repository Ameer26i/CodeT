import { useCallback, useEffect, useRef, useState } from 'react';

const EXIT_DURATION_MS = 240;

export function useFullscreenElement<T extends HTMLElement>() {
  const elementRef = useRef<T>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const timerRef = useRef<number | null>(null);

  const closeFullscreen = useCallback(() => {
    if (!isFullscreen || isClosing) return;
    setIsClosing(true);
    timerRef.current = window.setTimeout(() => {
      setIsFullscreen(false);
      setIsClosing(false);
      timerRef.current = null;
    }, EXIT_DURATION_MS);
  }, [isFullscreen, isClosing]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, closeFullscreen]);

  const toggleFullscreen = () => {
    if (isFullscreen) {
      closeFullscreen();
    } else {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setIsClosing(false);
      setIsFullscreen(true);
    }
  };

  return { elementRef, isFullscreen, isClosing, toggleFullscreen };
}
