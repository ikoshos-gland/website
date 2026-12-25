import React, { useEffect, useRef } from 'react';
import './axon-thread.css';

// Between the hero and the page lies a synapse. Grains of light let go of the
// neurons above, drift across the gap and land on the dendrites of a second
// neuron; their light gathers in its cell body and the cell fires. Its one axon
// runs down the whole page. Scrolling carries the signal along it; where it crosses into a section it branches, flares and the
// section's heading comes up out of the dark. Drawn as dust, like the hero.
//
// It reads the page through [data-axon-sections]: every tall child is a section.

// A side branch and everything that grows from it. Distances run on from the axon.
interface Branch {
  s: number;            // where it leaves the axon
  top: number; bottom: number;
  grains: Float32Array; // x, y, distance, size
  lines: Float32Array[]; // x, y, distance along each stretch
  tips: Float32Array;   // x, y, distance, radius of the synaptic boutons
  litAt: number;        // when the signal jumped into it
  reach: number;        // greatest distance in it
  calm?: HTMLCanvasElement; dark?: HTMLCanvasElement; part?: HTMLCanvasElement; key?: number; // drawn once, stamped while nothing moves in it
}
// Empty space beside the text that branches may fill: [data-axon-room="next"]
// marks the text above it, the element with that id is what comes below.
interface Room { left: number; right: number; top: number; bottom: number }
interface Node { s: number; x: number; y: number; litAt: number; el: HTMLElement | null }
interface Dendrite extends Branch { ends: number[]; beads: number[] } // beads: start times of light running to the cell body
interface Mote { x: number; y: number; bend: number; end: number; tree: number; at: number; life: number; landed: boolean }
interface Soma { x: number; y: number; trees: Dendrite[]; grains: Float32Array; motes: Mote[]; high: number }
interface Path { x: Float32Array; y: Float32Array; low: Float32Array; s: Float32Array; n: number; dust: Float32Array; nodes: Node[]; branches: Branch[]; soma: Soma }

const STEP = 4;      // px between path samples
const PER = 3;       // dust grains per sample

const random = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
// Smooth wandering without a visible period, about -1..1.
const drift = (t: number, seed: number) => 0.55 * Math.sin(t / 97 + seed) + 0.3 * Math.sin(t / 41 + seed * 2.7) + 0.15 * Math.sin(t / 17.3 + seed * 5.1);

function growBranch(root: { x: number; y: number; s: number; dir: number }, length: number, inside: (x: number, y: number) => boolean, rnd: () => number, room?: Room, shape?: { turn: number; thick: number; depth: number }): Branch {
  const grains: number[] = [], tips: number[] = [], lines: Float32Array[] = [];
  let top = root.y, bottom = root.y;
  const grow = (x: number, y: number, dir: number, turn: number, len: number, from: number, thick: number, depth: number) => {
    // Leaves almost along its parent and bends away gradually, then wanders.
    const seed = rnd() * 60, line: number[] = [x, y, from];
    let d = 0, fork = len * (0.32 + rnd() * 0.3), ok = true;
    while (d < len) {
      const a = dir + turn * ease(d / Math.min(60, len * 0.5)) + 0.55 * drift(d * 1.5, seed) * ease(d / 30);
      if (room) {
        // Run on sideways, and lean back before the text or the pictures are reached.
        const half = (room.bottom - room.top) / 2, v = Math.max(-1, Math.min(1, (room.top + half - y) / half));
        const want = Math.atan2(v * 0.6, Math.cos(a) < 0 ? -1 : 1), off = Math.atan2(Math.sin(want - a), Math.cos(want - a));
        dir += off * (0.008 + 0.05 * v * v);
      }
      x += Math.cos(a) * 2; y += Math.sin(a) * 2; d += 2;
      if (!inside(x, y)) { ok = false; break; }
      line.push(x, y, from + d);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      const w = thick * (1 - 0.6 * (d / len));
      const count = rnd() < w * 0.55 ? 2 : 1;
      for (let k = 0; k < count; k++) grains.push(x + (rnd() - 0.5) * w * 2, y + (rnd() - 0.5) * w * 2, from + d, 0.45 + rnd() * 0.4 + w * 0.22);
      // Fine rootlets on the way.
      if (shape && depth < 2 && d > 40 && rnd() < 0.02) grow(x, y, a, (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), 22 + rnd() * 62, from + d, w * 0.5, depth + 3);
      if (rnd() < 0.014) tips.push(x, y, from + d, 1 + rnd() * 0.5); // swelling on the way
      if (d >= fork && depth < (shape?.depth ?? (room ? 5 : 3)) && len - d > 18) {
        // A fork: both daughters are thinner, one keeps more of the course.
        const side = rnd() < 0.5 ? -1 : 1, left = len - d;
        grow(x, y, a, side * (0.45 + rnd() * 0.45), left * (0.7 + rnd() * 0.4), from + d, w * 0.72, depth + 1);
        grow(x, y, a, -side * (0.15 + rnd() * 0.35), left * (0.85 + rnd() * 0.35), from + d, w * 0.85, depth + 1);
        lines.push(Float32Array.from(line));
        return;
      }
    }
    lines.push(Float32Array.from(line));
    if (ok || d > 12) tips.push(x, y, from + d, 1.5 + rnd() * 1.1);
  };
  // Into a room it turns off the axon sideways, towards the open space.
  const turn = shape ? shape.turn : room ? (room.left + room.right < 2 * root.x ? 1 : -1) * (1.15 + rnd() * 0.5) : (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.5);
  grow(root.x, root.y, root.dir, turn, length, 0, shape?.thick ?? (room ? 2.3 : 1.7), 0);
  let reach = 1;
  for (let i = 2; i < grains.length; i += 4) reach = Math.max(reach, grains[i]);
  return { s: root.s, top, bottom, reach, grains: Float32Array.from(grains), lines, tips: Float32Array.from(tips), litAt: -1 };
}

function buildPath(width: number, vh: number, sections: { top: number; el: HTMLElement }[], end: number, rooms: Room[]): Path {
  const rnd = random(4211);
  const edge = Math.max(0, (width - 1550) / 2) + Math.min(56, Math.max(20, width * 0.034));
  const gutter = Math.max(7, edge * 0.45), sway = Math.min(12, gutter * 0.5);
  const small = width < 768;
  // Side of the page after each crossing: right first, the story photo is on the left.
  const turns = sections.map((q, k) => ({ y: q.top, x: k % 2 ? gutter : width - gutter, half: small ? 38 : 100 }));
  // The cell body sits just above the first section; its axon leaves sideways.
  const heart = { x: width * 0.5, y: -Math.max(30, vh * 0.05) };
  turns[0].y = heart.y + turns[0].half + 14;
  turns.push({ y: end, x: width / 2, half: small ? 38 : 100 });
  const at = (y: number) => {
    let x = width / 2;
    for (const t of turns) x += (t.x - x) * ease((y - t.y + t.half) / (2 * t.half));
    return x;
  };
  // 1 in the open space between two sections, 0 beside their content.
  const open = (y: number) => Math.max(...turns.map((t) => ease((t.half * 0.95 - Math.abs(y - t.y)) / (t.half * 0.5))));

  const xs: number[] = [], ys: number[] = [], angles: number[] = [];
  let run = 0;
  for (let y = heart.y; y <= end;) {
    const x = at(y), slope = at(y + 1) - x, l = Math.hypot(1, slope), o = open(y);
    // Wander at right angles to the course, freely only where there is room.
    const off = Math.min(1, run / 90) * drift(run, 1.3) * (sway + (small ? 7 : 24) * o);
    xs.push(x + off / l); ys.push(Math.min(end, y - (off * slope) / l));
    y += STEP / l; run += STEP;
  }
  const n = xs.length, s = new Float32Array(n), low = new Float32Array(n), dust = new Float32Array(n * PER * 3);
  for (let i = 0; i < n; i++) {
    if (i) s[i] = s[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
    low[i] = i ? Math.max(low[i - 1], ys[i]) : ys[i];
    angles.push(Math.atan2(ys[Math.min(n - 1, i + 2)] - ys[Math.max(0, i - 2)], xs[Math.min(n - 1, i + 2)] - xs[Math.max(0, i - 2)]));
    // The axon thins towards its end and swells a little on the way.
    const thick = (3.6 - 1.5 * (i / n)) * (0.75 + 0.5 * (0.5 + 0.5 * drift(s[i] * 2.2, 4)));
    for (let k = 0; k < PER; k++) {
      const r = (rnd() + rnd() - 1) * thick, a = rnd() * 6.28, o = (i * PER + k) * 3;
      dust[o] = xs[i] + Math.cos(a) * r; dust[o + 1] = ys[i] + Math.sin(a) * r; dust[o + 2] = 0.5 + rnd() * 1.1;
    }
  }

  // Dendrites run out to both edges in a low band, like a root that parts the page.
  const band = vh * (small ? 0.13 : 0.15), high = heart.y - band;
  const trees: Dendrite[] = [];
  const sprout = (dir: number, turn: number, length: number, thick: number, depth: number, course?: Room) => {
    const b = growBranch({ x: heart.x + Math.cos(dir) * 9, y: heart.y + Math.sin(dir) * 6, s: 0, dir }, length,
      (x, y) => x > 4 && x < width - 4 && y > high && y < heart.y + 34, rnd, course, { turn, thick, depth });
    const ends: number[] = [];
    for (let i = 0; i < b.tips.length; i += 4) if (b.tips[i + 3] >= 1.5) ends.push(i);
    trees.push({ ...b, ends, beads: [] });
  };
  for (const side of [-1, 1]) {
    // Angle above the horizontal, share of the way to the edge, height of its course above the cell body.
    for (const [rise, far, lane] of [[0.02, 0.99, 0.02], [0.4, 0.84, 0.42], [0.72, 0.52, 0.74]]) {
      const y = heart.y - band * lane;
      sprout(side > 0 ? -rise : -Math.PI + rise, side * rise * 0.5, width * 0.5 * far * (0.95 + rnd() * 0.08), (small ? 2.2 : 3.1) * (0.6 + 0.4 * far), 4,
        { left: 0, right: width, top: y - band * 0.28, bottom: y + band * 0.28 });
    }
    sprout(-Math.PI / 2 + side * 0.3, side * 0.35, band * 0.7, small ? 1.4 : 1.8, 3);
  }
  // The cell body: a soft drop of grains, drawn out towards the axon.
  const body = new Float32Array((small ? 170 : 260) * 3);
  for (let i = 0; i < body.length; i += 3) {
    const a = rnd() * 6.283, q = Math.pow(rnd(), 0.6), k = small ? 0.75 : 1;
    body[i] = heart.x + Math.cos(a) * q * 15 * k; body[i + 1] = heart.y + Math.sin(a) * q * 12 * k; body[i + 2] = 0.7 + rnd() * 1.2;
  }
  const motes: Mote[] = Array.from({ length: small ? 26 : 60 }, () => ({ x: 0, y: 0, bend: 0, end: 0, tree: 0, at: -1, life: 0, landed: true }));
  const soma: Soma = { ...heart, trees, grains: body, motes, high };

  const branches: Branch[] = [];
  for (let i = 30; i < n - 10;) {
    const o = open(ys[i]);
    // Beside the content a branch must stay in the margin; in the gaps it may spread.
    const inside = (x: number, y: number) => x > 2 && x < width - 2 && (open(y) > 0.2 || x < edge * 0.92 || x > width - edge * 0.92);
    const length = o > 0.4 ? (small ? 45 : 95) + rnd() * (small ? 60 : 190) : 26 + rnd() * 60;
    const b = growBranch({ x: xs[i], y: ys[i], s: s[i], dir: angles[i] }, length, inside, rnd);
    if (b.grains.length > 32) branches.push(b);
    i += Math.round((o > 0.4 ? (small ? 55 : 80) + rnd() * (small ? 60 : 150) : 130 + rnd() * 230) / STEP);
  }

  for (const q of rooms) {
    const inside = (x: number, y: number) => (x > q.left && x < width - 2 && y > q.top && y < q.bottom) || (y > q.top - 90 && y < q.bottom && (x > width - edge * 0.95 && x < width - 2));
    const count = small ? 2 : 4;
    for (let k = 0; k < count; k++) {
      const y = q.top + (q.bottom - q.top) * (0.02 + (0.62 * k) / count);
      let i = 0;
      while (i < n - 1 && low[i] < y) i++;
      const b = growBranch({ x: xs[i], y: ys[i], s: s[i], dir: angles[i] }, (q.right - q.left) * (0.95 - 0.14 * ((k * 2) % 3)), inside, rnd, q);
      if (b.grains.length > 80) branches.push(b);
    }
  }

  const node = (y: number, el: HTMLElement | null): Node => {
    let i = 0;
    while (i < n - 1 && low[i] < y) i++;
    return { s: s[i], x: xs[i], y: ys[i], litAt: -1, el };
  };
  const nodes = [...sections.map((q) => node(q.top, q.el)), node(end, null)];
  return { x: Float32Array.from(xs), y: Float32Array.from(ys), low, s, n, dust, nodes, branches, soma };
}

const AxonThread: React.FC = () => {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const box = boxRef.current, canvas = canvasRef.current;
    const list = box?.parentElement?.querySelector<HTMLElement>('[data-axon-sections]');
    const ctx = canvas?.getContext('2d');
    if (!box || !canvas || !list || !ctx) return;

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Soft light of a bouton, drawn once and stamped.
    const halo = document.createElement('canvas');
    halo.width = halo.height = 48;
    const hc = halo.getContext('2d');
    if (hc) {
      const g = hc.createRadialGradient(24, 24, 0, 24, 24, 24);
      g.addColorStop(0, 'rgba(250,205,140,0.6)'); g.addColorStop(0.3, 'rgba(240,176,100,0.2)'); g.addColorStop(1, 'rgba(240,160,90,0)');
      hc.fillStyle = g; hc.fillRect(0, 0, 48, 48);
    }
    let path: Path | null = null;
    let w = 0, h = 0, tip = 0, raf = 0, last = 0, visible = false, pulse = -1, rest = 0;
    let touched: HTMLElement[] = [];

    const index = (arr: Float32Array, v: number) => {
      let a = 0, b = arr.length - 1;
      while (a < b) { const m = (a + b) >> 1; if (arr[m] < v) a = m + 1; else b = m; }
      return a;
    };

    const measure = () => {
      const base = list.getBoundingClientRect().top;
      const kids = [...list.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.offsetHeight > 200);
      if (kids.length < 2) return;
      const foot = kids[kids.length - 1];
      const nw = box.clientWidth, nh = canvas.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      if (nw !== w || nh !== h) { canvas.width = Math.round(nw * ratio); canvas.height = Math.round(nh * ratio); }
      w = nw; h = nh;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const rooms = [...list.querySelectorAll<HTMLElement>('[data-axon-room]')].flatMap((text) => {
        const below = document.getElementById(text.dataset.axonRoom ?? '');
        if (!below) return [];
        const a = text.getBoundingClientRect(), z = below.getBoundingClientRect();
        const room = { left: a.left, right: z.right, top: a.bottom - base + 22, bottom: z.top - base - 16 };
        return room.bottom - room.top > 50 ? [room] : [];
      });
      const old = new Map(path?.nodes.map((n) => [n.el, n.litAt]));
      const share = path && path.n ? tip / path.s[path.n - 1] : 0;
      path = buildPath(w, h, kids.slice(0, -1).map((el) => ({ el, top: el.getBoundingClientRect().top - base })), foot.getBoundingClientRect().top - base, rooms);
      path.nodes.forEach((n) => { n.litAt = old.get(n.el) ?? -1; });
      tip = share * path.s[path.n - 1];
      touched = kids.slice(0, -1);
      if (!still) path.nodes.forEach((n) => { if (n.el) n.el.dataset.axon = n.litAt >= 0 ? 'lit' : 'dark'; });
      wake();
    };

    // A branch at rest is stamped as one picture; only what glows is drawn grain by grain.
    const stamp = (b: Branch, look: 'calm' | 'dark' | 'part', paint: (c: CanvasRenderingContext2D) => void) => {
      let left = Infinity, right = -Infinity;
      for (let i = 0; i < b.grains.length; i += 4) { left = Math.min(left, b.grains[i]); right = Math.max(right, b.grains[i]); }
      left = Math.floor(left - 14);
      const up = Math.floor(b.top - 14), k = Math.min(window.devicePixelRatio || 1, 1.5);
      let c = b[look];
      if (!c) {
        c = document.createElement('canvas');
        c.width = Math.ceil((right + 14 - left) * k); c.height = Math.ceil((b.bottom + 14 - up) * k);
        const p = c.getContext('2d');
        if (p) { p.scale(k, k); p.translate(-left, -up); p.globalCompositeOperation = 'lighter'; p.lineCap = 'round'; paint(p); }
        b[look] = c;
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(c, left, up, c.width / k, c.height / k);
    };

    // From the blue of the neurons above to the gold of the axon.
    const shades = ['#f0c07c', '#e6c39a', '#cfc0bd', '#b0b6dc', '#8fabf5'];
    let fired = -9;
    const drawSoma = (c: Soma, born: number, time: number, dt: number) => {
      if (born <= 0) return;
      const speed = w < 768 ? 190 : 300;
      // Motes: let go above, sway down, land on the end of a dendrite.
      if (!still) for (const m of c.motes) {
        if (m.at < 0) {
          if (Math.random() > dt * 0.55) continue;
          m.tree = (Math.random() * c.trees.length) | 0;
          const t = c.trees[m.tree];
          if (!t.ends.length) continue;
          m.end = t.ends[(Math.random() * t.ends.length) | 0];
          m.x = t.tips[m.end] + (Math.random() - 0.5) * 160; m.y = t.tips[m.end + 1] - 140 - Math.random() * 220;
          m.bend = (Math.random() - 0.5) * 70; m.at = time; m.life = 2.4 + Math.random() * 2.6; m.landed = false;
        }
        const t = c.trees[m.tree], k = (time - m.at) / m.life, ex = t.tips[m.end], ey = t.tips[m.end + 1];
        if (k >= 1) {
          if (!m.landed) { m.landed = true; if (t.beads.length < 4) t.beads.push(time + (t.reach - t.tips[m.end + 2]) / speed - t.reach / speed); }
          const f = time - m.at - m.life;
          if (f > 0.7) { m.at = -1; continue; }
          const z = 9 + f * 26;
          ctx.globalAlpha = (1 - f / 0.7) * 0.9 * born; ctx.drawImage(halo, ex - z, ey - z, z * 2, z * 2);
          continue;
        }
        const q = k * k * (3 - 2 * k), x = m.x + (ex - m.x) * q + Math.sin(k * 5) * m.bend * (1 - k), y = m.y + (ey - m.y) * k;
        ctx.globalAlpha = Math.min(1, k * 5) * (0.35 + 0.65 * k) * born;
        ctx.fillStyle = '#c3d3ff';
        const z = 1.1 + k * 0.9;
        ctx.beginPath(); ctx.arc(x, y, z, 0, 6.2832); ctx.fill();
        ctx.globalAlpha *= 0.35; ctx.drawImage(halo, x - 9, y - 9, 18, 18);
      }

      // Without motion the hero text stays where the dendrites would be.
      if (!still) for (const t of c.trees) {
        // It condenses from the ends inwards, following the light.
        const edge = t.reach * (1 - born * 1.25) - born * 62;
        t.beads = t.beads.filter((b) => {
          if (time - b < t.reach / speed) return true;
          if (born >= 1) fired = time;
          return false;
        });
        const heat = (d: number) => {
          let v = 0;
          for (const b of t.beads) { const f = d - (t.reach - (time - b) * speed); if (f > 0) v = Math.max(v, Math.exp(-f / 34)); }
          return v;
        };
        const whole = (ctx: CanvasRenderingContext2D, heat: (d: number) => number) => {
        ctx.lineCap = 'round';
        for (const l of t.lines) {
          const a = Math.min(1, Math.max(0, (l[2] - edge) / 60));
          if (!a) continue;
          ctx.beginPath(); ctx.moveTo(l[0], l[1]);
          for (let i = 6; i < l.length; i += 6) ctx.lineTo(l[i], l[i + 1]);
          const f = l[2] / t.reach;
          ctx.globalAlpha = a * 0.17; ctx.lineWidth = 2.6 - 1.8 * f; ctx.strokeStyle = shades[Math.min(4, (f * 5) | 0)]; ctx.stroke();
        }
        const g = t.grains;
        for (let i = 0; i < g.length; i += 4) {
          const d = g[i + 2], a = Math.min(1, (d - edge) / 60);
          if (a <= 0) continue;
          const hot = heat(d);
          ctx.fillStyle = hot > 0.4 ? '#fff3dd' : shades[Math.min(4, ((d / t.reach) * 5) | 0)];
          ctx.globalAlpha = a * (0.42 + 0.58 * hot);
          const z = g[i + 3] * (1 + hot * 0.5);
          ctx.fillRect(g[i], g[i + 1], z, z);
        }
        for (let i = 0; i < t.tips.length; i += 4) {
          const d = t.tips[i + 2], z = t.tips[i + 3] * 0.75, a = Math.min(1, Math.max(0, (d - edge) / 60));
          ctx.fillStyle = shades[Math.min(4, ((d / t.reach) * 5) | 0)];
          ctx.globalAlpha = a * 0.75;
          ctx.beginPath(); ctx.arc(t.tips[i], t.tips[i + 1], z, 0, 6.2832); ctx.fill();
        }
        };
        if (edge > -60) {
          const key = Math.round(edge / 3);
          if (t.key !== key) { t.key = key; t.part = undefined; }
          stamp(t, 'part', (p) => whole(p, () => 0));
        } else stamp(t, 'calm', (p) => whole(p, () => 0));
        if (!t.beads.length) continue;
        ctx.fillStyle = '#fff3dd';
        for (let i = 0; i < t.grains.length; i += 4) {
          const hot = heat(t.grains[i + 2]);
          if (hot < 0.08 || t.grains[i + 2] < edge) continue;
          const z = t.grains[i + 3] * (1 + hot * 0.5);
          ctx.globalAlpha = hot; ctx.fillRect(t.grains[i], t.grains[i + 1], z, z);
        }
      }

      const life = ease((born - 0.55) / 0.45), beat = Math.exp(-(time - fired) * 2.2);
      const r = (w < 768 ? 70 : 120) * (1 + 0.25 * beat), v = life * (0.42 + 0.4 * beat);
      const glow = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
      glow.addColorStop(0, `rgba(255,222,168,${v})`); glow.addColorStop(0.14, `rgba(244,180,104,${v * 0.5})`); glow.addColorStop(0.45, `rgba(200,110,66,${v * 0.12})`); glow.addColorStop(1, 'rgba(120,60,60,0)');
      ctx.globalAlpha = 1; ctx.fillStyle = glow; ctx.fillRect(c.x - r, c.y - r, r * 2, r * 2);
      ctx.fillStyle = beat > 0.4 ? '#fff3dd' : '#f6cf93';
      for (let i = 0; i < c.grains.length; i += 3) { ctx.globalAlpha = life * 0.7; ctx.fillRect(c.grains[i], c.grains[i + 1], c.grains[i + 2], c.grains[i + 2]); }
    };

    const draw = (now: number) => {
      raf = 0;
      if (!path) return;
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016, time = now / 1000;
      last = now;
      const top = canvas.getBoundingClientRect().top - list.getBoundingClientRect().top; // canvas origin in path space
      const goal = path.s[index(path.low, top + h * 0.72)];
      tip = still ? path.s[path.n - 1] : tip + (goal - tip) * (1 - Math.exp(-dt * 4.2));

      const from = Math.max(0, index(path.low, top - 50) - 1), to = Math.min(path.n - 1, index(path.low, top + h + 50));
      // Now and then a small impulse follows from the top of the screen.
      if (!still) {
        if (pulse < 0) { rest -= dt; if (rest < 0) pulse = path.s[from]; if (time - fired < 0.05) pulse = 0; }
        else { pulse += dt * 620; if (pulse > tip) { pulse = -1; rest = 3.5; } }
      }

      // How far the second neuron has come together: 0 as it enters the screen, 1 when its cell body fires.
      const soma = path.soma;
      const born = still ? 1 : Math.min(1, Math.max(0, (h * 1.04 - (soma.y - top)) / (h * 0.36)));

      // Nothing of the picture is on screen yet: the canvas still hangs below the window.
      if (!still && soma.high - 400 > top + (window.innerHeight - canvas.getBoundingClientRect().top)) {
        if (visible && !document.hidden) raf = requestAnimationFrame(draw);
        return;
      }
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.translate(0, -top);
      ctx.globalCompositeOperation = 'lighter';
      const { x, y, s, dust } = path;
      const tipAt = index(s, tip);
      const line = (a: number, b: number, style: string, width: number) => {
        if (b <= a) return;
        ctx.beginPath(); ctx.moveTo(x[a], y[a]);
        for (let i = a + 1; i <= b; i++) ctx.lineTo(x[i], y[i]);
        ctx.strokeStyle = style; ctx.lineWidth = width; ctx.stroke();
      };
      line(Math.max(from, tipAt), to, 'rgba(128,163,255,0.13)', 1);
      line(from, Math.min(to, tipAt), 'rgba(240,192,124,0.10)', 6);
      line(from, Math.min(to, tipAt), 'rgba(240,200,140,0.34)', 1);

      for (let i = from; i <= to; i++) {
        const behind = tip - s[i], in0 = tip > 0.5 ? 1 : Math.min(1, born * 1.5);
        let a: number;
        if (behind < 0) { ctx.fillStyle = '#80a3ff'; a = 0.3; }
        else {
          const wave = Math.exp(-behind / 170), p = pulse > s[i] ? Math.exp(-(pulse - s[i]) / 60) : 0;
          ctx.fillStyle = wave + p > 0.45 ? '#ffedd1' : '#f0c07c';
          a = 0.34 + 0.66 * Math.min(1, wave + p);
        }
        ctx.globalAlpha = a * in0;
        for (let k = 0; k < PER; k++) { const o = (i * PER + k) * 3, z = dust[o + 2]; ctx.fillRect(dust[o], dust[o + 1], z, z); }
      }

      for (const n of path.nodes) {
        const on = tip >= n.s - 2;
        if (on && n.litAt < 0) { n.litAt = still ? 0 : time; if (n.el && !still) n.el.dataset.axon = 'lit'; }
        if (!on && n.litAt >= 0 && n.s - tip > 60) { n.litAt = -1; if (n.el && !still) n.el.dataset.axon = 'dark'; }
        if (n === path.nodes[0] || n.y < top - 240 || n.y > top + h + 240) continue;
        const age = n.litAt < 0 ? -1 : time - n.litAt;
        if (age >= 0) {
          const g = 0.07 + (still ? 0 : 0.34 * Math.exp(-age * 1.6)), r = 170;
          const glow = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, r);
          glow.addColorStop(0, `rgba(240,176,96,${g})`); glow.addColorStop(0.35, `rgba(200,120,70,${g * 0.28})`); glow.addColorStop(1, 'rgba(120,60,60,0)');
          ctx.globalAlpha = 1; ctx.fillStyle = glow; ctx.fillRect(n.x - r, n.y - r, r * 2, r * 2);
        }
      }

      if (soma.y + 60 > top && soma.high < top + h) drawSoma(soma, born, time, dt);

      // Branches: the signal runs on into each one as it passes the fork.
      for (const b of path.branches) {
        if (b.bottom < top - 10 || b.top > top + h + 10) continue;
        // The signal leaps into a branch and runs on by itself, however slowly the page moves.
        if (tip < b.s) b.litAt = -1; else if (b.litAt < 0) b.litAt = time;
        const front = b.litAt < 0 ? tip - b.s : still ? 1e5 : Math.max(tip - b.s, (time - b.litAt) * 460), echo = pulse - b.s;
        const heat = (d: number) => Math.min(1, (front > d ? Math.exp(-(front - d) / 130) : 0) + (echo > d && front > d ? 0.8 * Math.exp(-(echo - d) / 50) : 0));
        const whole = (ctx: CanvasRenderingContext2D, front: number, heat: (d: number) => number) => {
        ctx.lineCap = 'round';
        for (const l of b.lines) {
          const lit = front > l[2];
          ctx.beginPath(); ctx.moveTo(l[0], l[1]);
          for (let i = 6; i < l.length; i += 6) ctx.lineTo(l[i], l[i + 1]);
          ctx.globalAlpha = lit ? 0.16 : 0.09; ctx.lineWidth = lit ? 1.3 : 1;
          ctx.strokeStyle = lit ? '#f0c07c' : '#80a3ff'; ctx.stroke();
        }
        const g = b.grains;
        for (let i = 0; i < g.length; i += 4) {
          const d = g[i + 2], hot = heat(d), z = g[i + 3];
          ctx.fillStyle = front < d ? '#80a3ff' : hot > 0.45 ? '#ffedd1' : '#f0c07c';
          ctx.globalAlpha = front < d ? 0.26 : 0.36 + 0.6 * hot;
          ctx.fillRect(g[i], g[i + 1], z, z);
        }
        const t = b.tips;
        for (let i = 0; i < t.length; i += 4) {
          const d = t[i + 2], hot = heat(d), z = t[i + 3] * (1 + 0.5 * hot);
          ctx.fillStyle = front < d ? '#80a3ff' : '#f6cf93';
          if (front >= d) { ctx.globalAlpha = 0.3 + 0.7 * hot; ctx.drawImage(halo, t[i] - z * 5, t[i + 1] - z * 5, z * 10, z * 10); }
          ctx.globalAlpha = front < d ? 0.3 : 0.6 + 0.4 * hot;
          ctx.beginPath(); ctx.arc(t[i], t[i + 1], z, 0, 6.2832); ctx.fill();
        }
        };
        if (front < 0) stamp(b, 'dark', (p) => whole(p, -1, () => 0));
        else if (front > b.reach) {
          stamp(b, 'calm', (p) => whole(p, 1e9, () => 0));
          if (front > b.reach + 400 && !(echo > 0 && echo < b.reach + 200)) continue;
          ctx.fillStyle = '#ffedd1';
          for (let i = 0; i < b.grains.length; i += 4) {
            const hot = heat(b.grains[i + 2]);
            if (hot < 0.08) continue;
            ctx.globalAlpha = hot * 0.8; ctx.fillRect(b.grains[i], b.grains[i + 1], b.grains[i + 3], b.grains[i + 3]);
          }
        }
        else whole(ctx, front, heat);
      }

      if (!still && tip > 4 && tip < s[path.n - 1] - 4) {
        const g = ctx.createRadialGradient(x[tipAt], y[tipAt], 0, x[tipAt], y[tipAt], 34);
        g.addColorStop(0, 'rgba(255,237,209,0.95)'); g.addColorStop(0.12, 'rgba(255,205,140,0.55)'); g.addColorStop(1, 'rgba(240,160,90,0)');
        ctx.globalAlpha = Math.min(1, tip / 40); ctx.fillStyle = g;
        ctx.fillRect(x[tipAt] - 34, y[tipAt] - 34, 68, 68);
      }
      ctx.restore();
      if (!still && visible && !document.hidden) raf = requestAnimationFrame(draw);
    };
    const wake = () => { if (!raf && (visible || still)) { last = 0; raf = requestAnimationFrame(draw); } };

    const ro = new ResizeObserver(measure);
    ro.observe(list); // sections load lazily and change its height
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
    io.observe(box);
    document.addEventListener('visibilitychange', wake);
    if (still) window.addEventListener('scroll', wake, { passive: true });
    measure();

    return () => {
      ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('scroll', wake);
      if (raf) cancelAnimationFrame(raf);
      touched.forEach((el) => { delete el.dataset.axon; });
    };
  }, []);

  return (
    <div ref={boxRef} className="axon-thread" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
};

export default AxonThread;
