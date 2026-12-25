import React, { useEffect, useRef, useState } from 'react';
import { useContent } from '../i18n/LanguageContext';
import type { Universe } from './hero/neuronUniverse';
import './hero/hero.css';

const Hero: React.FC = () => {
  const { hero } = useContent();
  const sectionRef = useRef<HTMLElement>(null);
  const holderRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    const section = sectionRef.current;
    const holder = holderRef.current;
    if (!section || !holder) return;

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lite = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    // Created here, not in JSX: a disposed WebGL canvas cannot be reused when
    // React runs the effect again.
    const canvas = document.createElement('canvas');
    holder.appendChild(canvas);

    let universe: Universe | null = null;
    let cancelled = false;
    let onScreen = true;
    const sync = () => universe?.setRunning(onScreen && !document.hidden);

    const onScroll = () => {
      const travel = section.offsetHeight - window.innerHeight;
      const p = still || travel <= 0 ? 0 : Math.min(1, Math.max(0, -section.getBoundingClientRect().top / travel));
      section.style.setProperty('--dive', p.toFixed(4));
      universe?.setProgress(p);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    document.addEventListener('visibilitychange', sync);
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync(); });
    io.observe(section);

    import('./hero/neuronUniverse')
      .then(({ createUniverse }) => (cancelled ? null : createUniverse(canvas, { lite, still, copy: section.querySelector<HTMLElement>('.hero-copy') })))
      .then((u) => {
        if (!u) return;
        if (cancelled) { u.dispose(); return; }
        universe = u;
        setState('ready');
        onScroll();
        sync();
      })
      .catch((e) => { console.warn('hero scene unavailable', e); if (!cancelled) setState('failed'); });

    return () => {
      cancelled = true;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('visibilitychange', sync);
      io.disconnect();
      universe?.dispose();
      canvas.remove();
    };
  }, []);

  // The opening scene waits for this one.
  useEffect(() => { if (state !== 'loading') window.dispatchEvent(new Event('hero-ready')); }, [state]);

  return (
    <section ref={sectionRef} className="hero" data-state={state}>
      <div className="hero-stage">
        <div ref={holderRef} className="hero-canvas" aria-hidden="true" />
        <div className="hero-shade" aria-hidden="true" />
        <div className="hero-copy">
          <h1 className="hero-title font-instrument">
            <span><em>Mens</em> in Machina,</span>{' '}
            <span>Machina in <em>Mente</em></span>
          </h1>
          <p className="hero-tagline">{hero.tagline}</p>
          <div className="hero-foot">
            <div className="hero-bio">
              <span className="font-great-vibes hero-name">Mert Koca</span>
              <p>{hero.bio}</p>
            </div>
            <p className="hero-credit">{hero.sceneCredit}</p>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Hero;
