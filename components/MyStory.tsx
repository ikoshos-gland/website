import React, { useEffect, useRef, useState } from 'react';
import { useContent } from '../i18n/LanguageContext';
import StreamText from './StreamText';
import './my-story.css';

// Portraits are cropped, desaturated copies of freely licensed photos. The
// credits below are required by those licenses: keep them if a photo stays.
const HEROES = [
  { key: 'peterson', focus: '64% 30%', by: 'Shane Balkowitsch', license: 'CC BY-SA 4.0', href: 'https://commons.wikimedia.org/wiki/File:A_Lifetime_of_Contemplation_with_Dr._Jordan_B._Peterson_Wet_Plate_Collodion.jpg' },
  { key: 'goggins', focus: '42% 0%', by: 'Brandon Rogers, U.S. Navy', license: 'Public domain', href: 'https://commons.wikimedia.org/wiki/File:US_Navy_070723-N-6138R-001_U.S._Navy_SEAL,_Petty_Officer_1st_Class_David_Goggins_runs_135_miles_through_Death_Valley,_California_in_the_Kiehl%27s_Badwater_Ultra_Marathon.jpg' },
  { key: 'sapolsky', focus: '50% 20%', by: 'Cmichel67', license: 'CC BY-SA 4.0', href: 'https://commons.wikimedia.org/wiki/File:Robert_Sapolsky_in_2023.jpg' },
  { key: 'lipton', focus: '45% 20%', by: 'Cestyksobe', license: 'CC BY 3.0', href: 'https://commons.wikimedia.org/wiki/File:Bruce_Lipton.jpg' },
] as const;

const MyStory: React.FC = () => {
  const { myStory } = useContent();
  const rowRef = useRef<HTMLUListElement>(null);
  const [lit, setLit] = useState(false);
  const beliefRef = useRef<HTMLParagraphElement>(null);
  const creditsRef = useRef<HTMLParagraphElement>(null);

  // The credits end where the longest line of the sentence above them ends.
  useEffect(() => {
    const belief = beliefRef.current;
    const credits = creditsRef.current;
    if (!belief || !credits) return;
    const fit = () => {
      const range = document.createRange();
      range.selectNodeContents(belief);
      credits.style.maxWidth = `${Math.ceil(range.getBoundingClientRect().width)}px`;
    };
    const ro = new ResizeObserver(fit);
    ro.observe(belief);
    document.fonts.ready.then(fit);
    return () => ro.disconnect();
  }, [myStory]);

  // The portraits come out of the dark once, when the row scrolls into view.
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setLit(true); io.disconnect(); }
    }, { threshold: 0.15 });
    io.observe(row);
    return () => io.disconnect();
  }, []);

  return (
    <section id="story" className="story" aria-labelledby="story-title">
      <div className="story-intro">
        <img className="story-me" src="/img/mystory.webp" alt={myStory.imageAlt} width={1200} height={1200} loading="lazy" />
        <div className="story-lead">
          <h2 id="story-title">{myStory.heading}</h2>
          <p data-axon-room="story-heroes"><StreamText text={myStory.paras[0]} /></p>
        </div>
      </div>

      <ul id="story-heroes" ref={rowRef} className="story-heroes" data-lit={lit}>
        {HEROES.map((h, i) => {
          const c = myStory.heroes[h.key];
          return (
            <li key={h.key} style={{ '--i': i } as React.CSSProperties}>
              <img src={`/img/heroes/${h.key}.webp`} alt={c.name} loading="lazy" style={{ objectPosition: h.focus }} />
              <div className="story-hero-copy">
                <h3>{c.name}</h3>
                <p>{c.lesson}</p>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="story-creed">
        <p ref={beliefRef} className="story-belief">{myStory.paras[1]}</p>
        <p>{myStory.paras[2]}</p>
      </div>

      <p ref={creditsRef} className="story-credits">
        {myStory.photoCredits}{' '}
        {HEROES.map((h, i) => (
          <React.Fragment key={h.key}>
            {i > 0 && ', '}
            <a href={h.href} target="_blank" rel="noopener noreferrer">{h.by} ({h.license})</a>
          </React.Fragment>
        ))}
      </p>
    </section>
  );
};

export default MyStory;
