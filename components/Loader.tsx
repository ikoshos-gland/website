import React, { useEffect, useRef } from 'react';
import { useContent } from '../i18n/LanguageContext';

// The first scene of the site: one spark, a neuron grows out of it, and when the
// page is ready the tissue swells like an expanding gel and opens onto the hero.
// Every place in it is measured from the middle, in units of the neuron's size.

const OPEN = 1150; // ms from the last spike to the open page

// x, y, distance along the branch from the cell body (0 to 1), size, own random number
const FIELDS = 5;

function growNeuron(count: number): Float32Array {
  let seed = 20;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const out: number[] = [];
  const step = 0.006;
  const grow = (x: number, y: number, dir: number, length: number, from: number, thick: number, depth: number) => {
    let a = dir, turn = 0;
    for (let d = 0; d < length; d += step) {
      turn = turn * 0.93 + (rnd() - 0.5) * 0.05;
      a += turn + Math.atan2(Math.sin(dir - a), Math.cos(dir - a)) * 0.03;
      x += Math.cos(a) * step; y += Math.sin(a) * step;
      const w = thick * (1 - 0.6 * (d / length));
      for (let k = 0; k < 1 + w * 1.6; k++) {
        const off = (rnd() + rnd() - 1) * w * 0.0065;
        out.push(x - Math.sin(a) * off, y + Math.cos(a) * off, from + d, 0.7 + rnd() * 0.8, rnd());
      }
      if (depth && d > 0.05 && rnd() < 0.034) {
        grow(x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.45 + rnd() * 0.5), (length - d) * (0.45 + rnd() * 0.4), from + d, w * 0.65, depth - 1);
      }
    }
    for (let k = 0; k < 5; k++) out.push(x + (rnd() - 0.5) * 0.012, y + (rnd() - 0.5) * 0.012, from + length, 1.3, rnd());
  };
  // A pyramidal cell: one long trunk up with a tuft, a skirt of dendrites, an axon down.
  grow(0.01, -0.03, -Math.PI / 2 + 0.08, 0.92, 0, 3, 3);
  for (const [dir, length] of [[2.75, 0.62], [3.3, 0.5], [2.15, 0.56], [0.35, 0.64], [-0.2, 0.46], [0.95, 0.52]]) {
    grow(Math.cos(dir) * 0.03, Math.sin(dir) * 0.03, dir, length, 0, 2, 3);
  }
  grow(0, 0.03, Math.PI / 2 + 0.1, 0.95, 0, 1.2, 1);
  for (let k = 0; k < 240; k++) {
    const r = Math.sqrt(rnd()) * 0.036, t = rnd() * 6.2832;
    out.push(Math.cos(t) * r, Math.sin(t) * r * 1.2, 0, 0.8 + rnd(), rnd());
  }
  // Fewer grains on a phone: every n-th one.
  const skip = Math.max(1, Math.ceil(out.length / FIELDS / count));
  const kept: number[] = [];
  for (let i = 0; i < out.length; i += FIELDS * skip) kept.push(...out.slice(i, i + FIELDS));
  return Float32Array.from(kept);
}

const Loader: React.FC<{ open: boolean; onGone: () => void }> = ({ open, onGone }) => {
  const { loader } = useContent();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const openRef = useRef(open);
  const goneRef = useRef(onGone);
  openRef.current = open;
  goneRef.current = onGone;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cell = growNeuron(window.innerWidth < 768 ? 2600 : 5200);
    let w = 0, h = 0, k = 1;
    const size = () => {
      w = window.innerWidth; h = window.innerHeight; k = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
    };
    size();
    window.addEventListener('resize', size);

    // On opening, the cell body drifts up and becomes the glowing heart of the hero.
    const heart = window.innerWidth < 768 ? 0.28 : 0.325;
    let cy = 0;
    const glow = (r: number, alpha: number) => {
      const g = ctx.createRadialGradient(w / 2, cy, 0, w / 2, cy, r);
      g.addColorStop(0, `rgba(255,214,150,${alpha})`);
      g.addColorStop(0.3, `rgba(240,170,90,${alpha * 0.32})`);
      g.addColorStop(1, 'rgba(240,150,70,0)');
      ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    };

    let raf = 0, openedAt = 0;
    const born = performance.now();
    const frame = (now: number) => {
      const t = (now - born) / 1000;
      if (openRef.current && !openedAt) openedAt = now;
      const out = openedAt ? Math.min(1, (now - openedAt) / (still ? 300 : OPEN)) : 0;
      if (out >= 1) { goneRef.current(); return; }

      cy = h * (0.5 + (heart - 0.5) * (still ? 0 : out * out * (3 - 2 * out)));
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);

      // Quick at first, then ever slower: it never stands still while something still loads.
      const grown = still ? 1 : Math.max(1 - Math.exp(-t / 0.55), Math.min(1, out * 4));
      const front = grown * 1.02;
      // The gel: slow to start, then everything drifts apart while the grains keep their size.
      const swell = still ? 0 : out * out * out;
      const unit = Math.min(w, h) * 0.36 * (1 + swell * 5.5);
      const spike = still || !openedAt ? 9 : (now - openedAt) / 260;
      const beat = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 4.2 - 1.2);

      if (out > 0) {
        // The dark opens from the cell body outwards.
        ctx.globalCompositeOperation = 'destination-out';
        ctx.globalAlpha = 1;
        if (still) { ctx.globalAlpha = out; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); }
        else {
          const p = Math.max(0, (out - 0.22) / 0.78), r = Math.hypot(w, h) * 0.95 * p * p;
          if (r > 1) {
            const g = ctx.createRadialGradient(w / 2, cy, 0, w / 2, cy, r);
            g.addColorStop(0, 'rgba(0,0,0,1)');
            g.addColorStop(0.5, 'rgba(0,0,0,0.85)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
          }
        }
      }

      ctx.globalCompositeOperation = 'lighter';
      glow(Math.min(w, h) * (0.1 + 0.05 * beat + (spike < 4 ? 0.3 * Math.exp(-spike * 0.8) : 0)), (0.34 + 0.16 * beat) * (1 - out));
      const fade = 1 - Math.pow(out, 5);
      for (let i = 0; i < cell.length; i += FIELDS) {
        const d = cell[i + 2];
        if (d > front) continue;
        const own = cell[i + 4];
        const tip = Math.max(0, 1 - (front - d) * 14) * (1 - out); // the growing ends glow
        const pulse = still ? 0 : Math.exp(-Math.pow((d - ((t * 0.62) % 1.5)) * 13, 2));
        const hit = Math.exp(-Math.pow((d - spike * 0.42) * 7, 2));
        const hot = Math.min(1, tip * 0.8 + pulse * 0.75 + hit);
        const x = w / 2 + cell[i] * unit * (1 + swell * own * 0.8), y = cy + cell[i + 1] * unit * (1 + swell * own * 0.8);
        if (x < 0 || y < 0 || x > w || y > h) continue;
        const s = cell[i + 3] * (1 + hot * 0.9 + swell * 1.6);
        // Gold at the cell body, blue at the ends, as in the scene behind.
        ctx.fillStyle = hot > 0.45 ? '#fff0d2' : d + own * 0.25 < 0.36 ? '#e9b467' : '#86a0ee';
        ctx.globalAlpha = fade * Math.min(1, 0.34 + own * 0.3 + hot * 0.6 + out * 0.3);
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }, []);

  return (
    <div className="fixed inset-0 z-[100]" style={{ pointerEvents: open ? 'none' : 'auto' }}>
      <canvas ref={canvasRef} className="block w-full h-full" aria-hidden="true" />
      {!open && <p role="status" className="sr-only">{loader.loading}</p>}
    </div>
  );
};

export default Loader;
