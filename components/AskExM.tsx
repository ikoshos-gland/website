import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useContent } from '../i18n/LanguageContext';
import './askexm/map.css';
import './askexm/askexm.css';

const SITE = 'https://askexm.mertoshi.online';

// Recorded runs of the agent: the papers it found and those it cited.
interface Run { topic: string; found: string[]; cited: string[] }

// The live literature map of AskExM, on which real runs of its agent are replayed. A topic or a paper opens the assistant with
// that paper already in the question box (#ask=, see site-chat/public/app.js).
const AskExM: React.FC = () => {
  const { askexm } = useContent();
  const sectionRef = useRef<HTMLElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [marked, setMarked] = useState(false);

  useEffect(() => {
    const section = sectionRef.current;
    const box = mapRef.current;
    if (!section || !box) return;

    let gone = false;
    let started = false;
    let opened = false;
    let seen = false;
    let map: any = null;
    // Its own element: shutting the map down also ends its WebGL context.
    const host = document.createElement('div');
    host.className = 'askexm-host';
    box.appendChild(host);

    const go = (paper: { id: string; hub?: boolean } | null) => {
      if (paper) window.open(`${SITE}/${paper.hub ? '' : `#ask=${encodeURIComponent(paper.id)}`}`, '_blank', 'noopener');
    };
    // The field grows year by year once the visitor can actually see it.
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pulse = (kind: 'scan' | 'mark' | 'expand') => {
      if (!still) window.dispatchEvent(new CustomEvent('askexm-pulse', { detail: { kind } }));
    };
    const open = () => { if (map && seen && !opened) { opened = true; map.tarih(); play(); } };

    // Replays: scan, mark the papers found, open the cited ones into a graph.
    const wait = (ms: number) => new Promise<void>((done) => {
      let left = ms;
      const tick = () => { if (gone) return; if (seen && !document.hidden) left -= 60; if (left <= 0) done(); else window.setTimeout(tick, 60); };
      tick();
    });
    const play = async () => {
      const runs = await fetch('/askexm/runs.json').then((r) => r.json() as Promise<Run[]>).catch((): Run[] => []);
      if (!runs.length || gone) return;
      if (still) { setRun(runs[0]); setMarked(true); map.genles({ cited: runs[0].cited }); return; }
      await wait(6600); // the field finishes growing first
      for (let k = 0; !gone; k = (k + 1) % runs.length) {
        const now = runs[k];
        setMarked(false); setRun(now);
        pulse('scan');
        await wait(1100);
        map.izle('found', now.found);
        setMarked(true);
        pulse('mark');
        await wait(3200);
        map.genles({ cited: now.cited });
        pulse('expand');
        await wait(300);
        host.querySelectorAll<HTMLElement>('.hr-e').forEach((e) => { e.tabIndex = -1; });
        await wait(9500);
        map.sifirla();
        await wait(1500);
        setRun(null);
        await wait(6000);
      }
    };

    const near = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || started) return;
      started = true;
      near.disconnect();
      import('./askexm/map.js')
        .then(({ Harita }) => (gone ? null : Harita(host, {
          graph: '/askexm/graph.json',
          awake: () => seen,
          onPick: go,
          onTopic: go,
          panel: () => {
            const w = host.offsetWidth, h = host.offsetHeight;
            if (w < 900) return { x: 14, y: 14, w: w - 28, h: h - 28 };
            const x = Math.max(w * 0.45, Math.min(w * 0.5, 440));
            return { x, y: h * 0.08, w: Math.max(240, w - x - 28), h: h * 0.84 };
          },
        })))
        .then((m) => {
          if (!m) return;
          if (gone) { m.kapat(); return; }
          map = m;
          m.ayar({ adlar: 1 });
          section.dataset.ready = 'true';
          open();
        })
        .catch((e) => console.warn('literature map unavailable', e));
    }, { rootMargin: '700px 0px' });
    near.observe(section);

    const view = new IntersectionObserver(([e]) => { seen = e.isIntersecting; open(); }, { threshold: 0.3 });
    view.observe(box);

    return () => {
      gone = true;
      near.disconnect();
      view.disconnect();
      map?.kapat();
      host.remove();
    };
  }, []);

  return (
    <section ref={sectionRef} id="askexm" className="askexm" aria-labelledby="askexm-title">
      <div className="askexm-stage" data-axon-frame>
        <div ref={mapRef} className="askexm-map" aria-hidden="true" />
        <div className="askexm-copy">
          <h2 id="askexm-title">AskExM</h2>
          <p className="askexm-tagline">{askexm.tagline}</p>
          <p>{askexm.body}</p>
          <p className="askexm-news">{askexm.news}</p>
          <div className="askexm-scan" aria-hidden="true">
            {run && (
              <React.Fragment key={run.topic}>
                <p>{askexm.scan} <mark>{run.topic}</mark></p>
                {marked && <p>{askexm.marked.replace('{n}', String(run.found.length)).replace('{c}', String(run.cited.length))}</p>}
              </React.Fragment>
            )}
          </div>
          <div className="askexm-links">
            <a className="askexm-open" href={SITE} target="_blank" rel="noopener noreferrer">
              {askexm.open}
              <ArrowUpRight size={18} aria-hidden="true" />
            </a>
            <Link className="askexm-blog" to="/blog">{askexm.blog}</Link>
          </div>
          <p className="askexm-note">{askexm.note}</p>
        </div>
      </div>
    </section>
  );
};

export default AskExM;
