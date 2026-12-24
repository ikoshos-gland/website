import React, { useEffect, useRef, useState } from 'react';

// Text that arrives word by word, the way a language model answers, once it is
// on screen. Every word is laid out from the start, so nothing below it moves;
// screen readers get the whole text at once.
const StreamText: React.FC<{ text: string }> = ({ text }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(0);
  const done = useRef(false);
  const words = text.split(' ');

  useEffect(() => {
    const el = ref.current;
    const total = text.split(' ').length;
    if (!el || done.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(total); return; }
    let timer = 0;
    let n = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const next = () => {
        // Tokens come in uneven little bursts.
        n = Math.min(total, n + (Math.random() < 0.25 ? 2 : 1));
        setShown(n);
        if (n < total) timer = window.setTimeout(next, 35 + Math.random() * 75);
        else done.current = true;
      };
      timer = window.setTimeout(next, 350);
    }, { rootMargin: '0px 0px -22% 0px' });
    io.observe(el);
    return () => { io.disconnect(); window.clearTimeout(timer); };
  }, [text]);

  return (
    <>
      <span className="sr-only">{text}</span>
      <span ref={ref} aria-hidden="true" className="stream" data-done={shown >= words.length}>
        {words.map((w, i) => (
          <React.Fragment key={i}>
            <span className={i < shown ? 'on' : undefined} data-last={i === shown - 1 || undefined}>{w}</span>{' '}
          </React.Fragment>
        ))}
      </span>
    </>
  );
};

export default StreamText;
