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
interface FrameSpec { left: number; right: number; top: number; bottom: number; sectionIndex: number }
interface FrameArm { x: Float32Array; y: Float32Array; s: Float32Array; alpha: Float32Array; n: number; dust: Float32Array }
interface FrameCorner { x: number; y: number; s: number; litAt: number }
interface FrameSoma {
  armIndex: number;
  x: number;
  y: number;
  s: number;
  rx: number;
  ry: number;
  glowR: number;
  grains: Float32Array;
  litAt: number;
}
interface MyelinSheath {
  armIndex: number;
  s0: number;
  s1: number;
  sMid: number;
  minY: number;
  maxY: number;
  alpha: number;
  lx: Float32Array;
  ly: Float32Array;
  rx: Float32Array;
  ry: Float32Array;
  grains: Float32Array;
}
interface RanvierNode {
  armIndex: number;
  x: number;
  y: number;
  s: number;
  alpha: number;
}
interface Astrocyte {
  x: number;
  y: number;
  armIndex: number;
  anchorS: number;
  reach: number;
  top: number;
  bottom: number;
  somaGrains: Float32Array;
  lines: Float32Array[];
  grains: Float32Array;
  endfeet: { x: number; y: number; dist: number }[];
  caLoad: number;
  caAt: number;
  endfootFlashAt: number;
  lastSpikeId: number;
  calm?: HTMLCanvasElement;
  dark?: HTMLCanvasElement;
}
interface Frame {
  sStart: number;
  sEnd: number;
  armLen: number;
  gapStart: number;
  gapEnd: number;
  top: number;
  bottom: number;
  cx: number;
  entryY: number;
  exitY: number;
  arms: [FrameArm, FrameArm];
  corners: FrameCorner[];
  somas: FrameSoma[];
  sheaths: MyelinSheath[];
  ranvier: RanvierNode[];
  astrocytes: Astrocyte[];
}
interface Node { s: number; x: number; y: number; litAt: number; el: HTMLElement | null }
interface Dendrite extends Branch { ends: number[]; beads: number[] } // beads: start times of light running to the cell body
interface Mote { x: number; y: number; bend: number; end: number; tree: number; at: number; life: number; landed: boolean }
interface Soma { x: number; y: number; trees: Dendrite[]; grains: Float32Array; motes: Mote[]; high: number }
interface Path { x: Float32Array; y: Float32Array; low: Float32Array; s: Float32Array; n: number; dust: Float32Array; nodes: Node[]; branches: Branch[]; soma: Soma; frame?: Frame }

const STEP = 4;      // px between path samples
const PER = 3;       // dust grains per sample

const random = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const smoother = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * k * (k * (k * 6 - 15) + 10); };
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

function buildFrameArm(
  side: -1 | 1,
  geom: { fl: number; fr: number; ft: number; fb: number; cx: number; entryY: number; exitY: number; r: number },
  compact: boolean,
  rnd: () => number,
) {
  const { fl, fr, ft, fb, cx, entryY, exitY, r } = geom;
  const edgeX = side < 0 ? fl : fr;
  const innerX = edgeX - side * r;
  const span = Math.abs(innerX - cx);
  const seed = side < 0 ? 7.3 : 19.1;

  // Dense raw polyline with zone (0 = horizontal/arch, 1 = vertical wall, 2 = corner arc).
  const rx: number[] = [], ry: number[] = [], rz: number[] = [];
  const pushPt = (x: number, y: number, z: number) => {
    if (rx.length && Math.hypot(x - rx[rx.length - 1], y - ry[ry.length - 1]) < 0.5) return;
    rx.push(x); ry.push(y); rz.push(z);
  };
  const cubic = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, z: number, steps: number) => {
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, m = 1 - t;
      pushPt(
        m * m * m * x0 + 3 * m * m * t * x1 + 3 * m * t * t * x2 + t * t * t * x3,
        m * m * m * y0 + 3 * m * m * t * y1 + 3 * m * t * t * y2 + t * t * t * y3,
        z,
      );
    }
  };
  const quad = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, z: number, steps: number) => {
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, m = 1 - t;
      pushPt(m * m * x0 + 2 * m * t * x1 + t * t * x2, m * m * y0 + 2 * m * t * y1 + t * t * y2, z);
    }
  };

  // 1. Top bifurcation arch leaving (cx, entryY) organically downward-and-outward.
  const archSteps = Math.max(20, Math.ceil(Math.hypot(span, ft - entryY) / 3));
  cubic(cx, entryY, cx + side * span * 0.22, entryY + (ft - entryY) * 0.72, cx + side * span * 0.48, ft, innerX, ft, 0, archSteps);
  // 2. Upper corner arc.
  const cornerSteps = Math.max(12, Math.ceil((r * 1.6) / 3));
  quad(innerX, ft, edgeX, ft, edgeX, ft + r, 2, cornerSteps);
  const topCornerRaw = rx.length - 1 - Math.floor(cornerSteps / 2);
  // 3. Vertical wall.
  const wallLen = Math.max(1, (fb - r) - (ft + r));
  const wallSteps = Math.max(16, Math.ceil(wallLen / 4));
  for (let j = 1; j <= wallSteps; j++) pushPt(edgeX, ft + r + (wallLen * j) / wallSteps, 1);
  // 4. Lower corner arc.
  quad(edgeX, fb - r, edgeX, fb, innerX, fb, 2, cornerSteps);
  const bottomCornerRaw = rx.length - 1 - Math.floor(cornerSteps / 2);
  // 5. Bottom convergence arch reuniting cleanly at (cx, exitY).
  cubic(innerX, fb, cx + side * span * 0.48, fb, cx + side * span * 0.22, exitY - (exitY - fb) * 0.72, cx, exitY, 0, archSteps);

  // Cumulative arc length on the clean polyline.
  const rawD = new Float32Array(rx.length);
  for (let i = 1; i < rx.length; i++) rawD[i] = rawD[i - 1] + Math.hypot(rx[i] - rx[i - 1], ry[i] - ry[i - 1]);
  const totalLen = rawD[rawD.length - 1];
  const topCornerD = rawD[Math.max(0, Math.min(rawD.length - 1, topCornerRaw))];
  const bottomCornerD = rawD[Math.max(0, Math.min(rawD.length - 1, bottomCornerRaw))];

  // Resample uniformly every STEP px and apply tapered organic normal wobble.
  const count = Math.max(2, Math.round(totalLen / STEP) + 1);
  const xArr = new Float32Array(count), yArr = new Float32Array(count), sArr = new Float32Array(count), aArr = new Float32Array(count);
  let rIdx = 0;
  for (let i = 0; i < count; i++) {
    const target = (totalLen * i) / (count - 1);
    while (rIdx < rawD.length - 2 && rawD[rIdx + 1] < target) rIdx++;
    const segLen = Math.max(1e-5, rawD[rIdx + 1] - rawD[rIdx]);
    const t = Math.min(1, Math.max(0, (target - rawD[rIdx]) / segLen));
    const bx = rx[rIdx] + (rx[rIdx + 1] - rx[rIdx]) * t;
    const by = ry[rIdx] + (ry[rIdx + 1] - ry[rIdx]) * t;
    const dx = rx[rIdx + 1] - rx[rIdx], dy = ry[rIdx + 1] - ry[rIdx], dl = Math.hypot(dx, dy) || 1;
    const nx = -dy / dl, ny = dx / dl;
    const isVert = rz[rIdx] === 1 && rz[rIdx + 1] === 1;
    const amp = isVert ? (compact ? 1.8 : 4.5) : (compact ? 2.5 : 5.5);
    const taper = ease(target / 45) * ease((totalLen - target) / 45);
    const off = drift(target * 1.15, seed) * amp * taper;
    xArr[i] = bx + nx * off;
    yArr[i] = by + ny * off;
    sArr[i] = target;
    if (compact && by > ft + r && by < fb - r) {
      const v = (by - (ft + r)) / wallLen;
      aArr[i] = 1 - 0.72 * ease(Math.min(v, 1 - v) / 0.225);
    } else {
      aArr[i] = 1;
    }
  }
  // Exact shared endpoints guarantee zero seam with the main trunk.
  xArr[0] = cx; yArr[0] = entryY;
  xArr[count - 1] = cx; yArr[count - 1] = exitY;

  const dust = new Float32Array(count * PER * 3);
  for (let i = 0; i < count; i++) {
    const by = yArr[i];
    const onWall = by > ft + r && by < fb - r;
    const thick = (onWall ? (compact ? 1.9 : 2.5) : (compact ? 2.4 : 3.2)) * (0.78 + 0.44 * (0.5 + 0.5 * drift(sArr[i] * 2.1, seed + 3)));
    for (let k = 0; k < PER; k++) {
      const rad = (rnd() + rnd() - 1) * thick, ang = rnd() * 6.2832, o = (i * PER + k) * 3;
      dust[o] = xArr[i] + Math.cos(ang) * rad;
      dust[o + 1] = yArr[i] + Math.sin(ang) * rad;
      dust[o + 2] = 0.5 + rnd() * 1.05;
    }
  }

  const pickAtD = (d: number) => {
    const idx = Math.min(count - 1, Math.max(0, Math.round((d / totalLen) * (count - 1))));
    return { idx, x: xArr[idx], y: yArr[idx], rawS: sArr[idx] };
  };
  return {
    arm: { x: xArr, y: yArr, s: sArr, alpha: aArr, n: count, dust } as FrameArm,
    totalLen,
    topCorner: pickAtD(topCornerD),
    bottomCorner: pickAtD(bottomCornerD),
  };
}

function makeFrameSoma(
  armIndex: number,
  x: number,
  y: number,
  s: number,
  rx: number,
  ry: number,
  angle: number,
  glowR: number,
  count: number,
  rnd: () => number,
): FrameSoma {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const phase = rnd() * 6.2832;
  const grains = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = rnd() * 6.2832;
    const lobe = 1 + 0.16 * Math.sin(3 * a + phase) + 0.1 * Math.cos(2 * a - phase * 0.7);
    const q = Math.pow(rnd(), 0.58) * lobe;
    const lx = Math.cos(a) * q * rx;
    const ly = Math.sin(a) * q * ry;
    const o = i * 3;
    grains[o] = x + lx * ca - ly * sa;
    grains[o + 1] = y + lx * sa + ly * ca;
    grains[o + 2] = 0.65 + rnd() * 1.15;
  }
  return { armIndex, x, y, s, rx, ry, glowR, grains, litAt: -1 };
}

function buildMyelinForArm(
  armIndex: number,
  arm: FrameArm,
  anchors: { s: number; collar: number }[],
  compact: boolean,
  rnd: () => number,
): { sheaths: MyelinSheath[]; ranvier: RanvierNode[] } {
  const sheaths: MyelinSheath[] = [];
  const ranvier: RanvierNode[] = [];
  const sorted = [...anchors].sort((a, b) => a.s - b.s);
  const minSpan = compact ? 36 : 48;
  const gap = compact ? 14 : 20;
  const baseTarget = compact ? 82 : 108;
  const maxRad = compact ? 4.3 : 6.2;

  const findIdx = (targetS: number) => {
    let idx = 0;
    while (idx < arm.n - 1 && arm.s[idx] < targetS) idx++;
    return idx;
  };

  for (let p = 0; p < sorted.length - 1; p++) {
    const startS = sorted[p].s + sorted[p].collar;
    const endS = sorted[p + 1].s - sorted[p + 1].collar;
    const spanLen = endS - startS;
    if (spanLen < minSpan) continue;

    let k = Math.max(1, Math.round(spanLen / baseTarget));
    while (k > 1 && spanLen - (k - 1) * gap < k * 24) k--;

    const weights = Array.from({ length: k }, () => 0.9 + rnd() * 0.2);
    const wSum = weights.reduce((acc, v) => acc + v, 0);
    const usable = spanLen - (k - 1) * gap;

    let cursor = startS;
    let prevEnd = -1;
    for (let seg = 0; seg < k; seg++) {
      const segLen = usable * (weights[seg] / wSum);
      const s0 = cursor;
      const s1 = cursor + segLen;
      cursor = s1 + gap;

      if (prevEnd >= 0) {
        const sNode = (prevEnd + s0) * 0.5;
        const pt = sampleArmAtS(arm, sNode);
        ranvier.push({ armIndex, x: pt.x, y: pt.y, s: sNode, alpha: arm.alpha[pt.idx] });
      }
      prevEnd = s1;

      const i0 = findIdx(s0);
      const i1 = findIdx(s1);
      if (i1 - i0 < 4) continue;
      const m = i1 - i0 + 1;
      const lx = new Float32Array(m), ly = new Float32Array(m);
      const rx = new Float32Array(m), ry = new Float32Array(m);
      let minY = Infinity, maxY = -Infinity, alphaSum = 0;

      for (let j = 0; j < m; j++) {
        const i = i0 + j;
        const u = j / (m - 1);
        const taper = ease(u / 0.14) * ease((1 - u) / 0.14);
        const rad = maxRad * (0.86 + 0.14 * Math.sin(u * Math.PI)) * (0.28 + 0.72 * taper);
        const prevI = Math.max(0, i - 1), nextI = Math.min(arm.n - 1, i + 1);
        const dx = arm.x[nextI] - arm.x[prevI], dy = arm.y[nextI] - arm.y[prevI];
        const dl = Math.hypot(dx, dy) || 1;
        const nx = -dy / dl, ny = dx / dl;
        const pxL = arm.x[i] + nx * rad, pyL = arm.y[i] + ny * rad;
        const pxR = arm.x[i] - nx * rad, pyR = arm.y[i] - ny * rad;
        lx[j] = pxL; ly[j] = pyL;
        rx[j] = pxR; ry[j] = pyR;
        minY = Math.min(minY, pyL, pyR);
        maxY = Math.max(maxY, pyL, pyR);
        alphaSum += arm.alpha[i];
      }

      const gCount = m * 5;
      const grains = new Float32Array(gCount * 3);
      for (let g = 0; g < gCount; g++) {
        const j = Math.floor(rnd() * m);
        const i = i0 + j;
        const cxPt = arm.x[i], cyPt = arm.y[i];
        const bias = rnd() < 0.65
          ? (rnd() < 0.5 ? 1 : -1) * (0.55 + rnd() * 0.45)
          : (rnd() * 2 - 1) * 0.55;
        const o = g * 3;
        grains[o] = cxPt + (lx[j] - cxPt) * bias + (rnd() - 0.5) * 1.4;
        grains[o + 1] = cyPt + (ly[j] - cyPt) * bias + (rnd() - 0.5) * 1.4;
        grains[o + 2] = 0.55 + rnd() * 0.85;
      }

      sheaths.push({
        armIndex,
        s0,
        s1,
        sMid: (s0 + s1) * 0.5,
        minY,
        maxY,
        alpha: alphaSum / m,
        lx,
        ly,
        rx,
        ry,
        grains,
      });
    }
  }
  return { sheaths, ranvier };
}

function buildAstrocyte(
  x: number,
  y: number,
  armIndex: number,
  targets: { x: number; y: number; s: number }[],
  inside: (px: number, py: number) => boolean,
  compact: boolean,
  rnd: () => number,
): Astrocyte {
  const somaCount = compact ? 38 : 58;
  const baseR = compact ? 4.2 : 5.8;
  const phase = rnd() * 6.2832;
  const somaGrains = new Float32Array(somaCount * 3);
  let top = y - baseR - 4, bottom = y + baseR + 4, reach = baseR;

  for (let i = 0; i < somaCount; i++) {
    const a = rnd() * 6.2832;
    const lobe = 1 + 0.24 * Math.sin(5 * a + phase);
    const q = Math.pow(rnd(), 0.55) * lobe;
    const o = i * 3;
    somaGrains[o] = x + Math.cos(a) * q * baseR;
    somaGrains[o + 1] = y + Math.sin(a) * q * baseR;
    somaGrains[o + 2] = 0.55 + rnd() * 0.95;
  }

  const lines: Float32Array[] = [];
  const grains: number[] = [];
  const endfeet: { x: number; y: number; dist: number }[] = [];

  const growRay = (rx: number, ry: number, dir: number, len: number, fromDist: number, thick: number, depth: number) => {
    const seed = rnd() * 60;
    const line: number[] = [rx, ry, fromDist];
    const forkAt = len * (0.3 + rnd() * 0.2);
    let d = 0;
    while (d < len) {
      const a = dir + 0.42 * drift(d * 2.2, seed) * ease(d / 18);
      rx += Math.cos(a) * 2;
      ry += Math.sin(a) * 2;
      d += 2;
      if (!inside(rx, ry)) break;
      const dist = fromDist + d;
      line.push(rx, ry, dist);
      top = Math.min(top, ry);
      bottom = Math.max(bottom, ry);
      reach = Math.max(reach, dist);

      // Spongiform feathery micro-cloud dust, denser around fine distal arbors.
      const gCount = depth > 0 ? (rnd() < 0.65 ? 3 : 2) : (rnd() < 0.5 ? 2 : 1);
      const spread = Math.max(1.2, thick * (depth > 0 ? 2.5 : 1.7));
      for (let k = 0; k < gCount; k++) {
        const ang = rnd() * 6.2832;
        const rad = rnd() * spread;
        const gx = rx + Math.cos(ang) * rad;
        const gy = ry + Math.sin(ang) * rad;
        grains.push(gx, gy, dist, depth > 0 ? 0.4 + rnd() * 0.45 : 0.48 + rnd() * 0.5);
        top = Math.min(top, gy);
        bottom = Math.max(bottom, gy);
      }

      if (d >= forkAt && depth < (compact ? 2 : 3) && len - d > 8) {
        const side = rnd() < 0.5 ? -1 : 1;
        const left = len - d;
        const spreadAng = 0.45 + rnd() * 0.4;
        growRay(rx, ry, a + side * spreadAng, left * (0.68 + rnd() * 0.3), dist, thick * 0.72, depth + 1);
        growRay(rx, ry, a - side * (0.25 + rnd() * 0.38), left * (0.72 + rnd() * 0.28), dist, thick * 0.78, depth + 1);
        lines.push(Float32Array.from(line));
        return;
      }
    }
    if (line.length > 6) lines.push(Float32Array.from(line));
  };

  // Targeted perinodal endfoot arms contacting nearby Nodes of Ranvier.
  let primaryAngle = 0;
  targets.forEach((t, tIdx) => {
    const dx = t.x - x, dy = t.y - y;
    const total = Math.max(1, Math.hypot(dx, dy));
    const dir = Math.atan2(dy, dx);
    if (tIdx === 0) primaryAngle = dir;
    const nx = -dy / total, ny = dx / total;
    const seed = rnd() * 50;
    const steps = Math.max(6, Math.ceil(total / 2));
    const line: number[] = [];
    for (let j = 0; j <= steps; j++) {
      const u = j / steps;
      const dist = u * total;
      const taper = ease(u / 0.2) * ease((1 - u) / 0.2);
      const off = drift(dist * 1.6, seed) * Math.min(7, total * 0.14) * taper;
      const px = x + dx * u + nx * off;
      const py = y + dy * u + ny * off;
      line.push(px, py, dist);
      top = Math.min(top, py);
      bottom = Math.max(bottom, py);
      reach = Math.max(reach, dist);
      const gCount = rnd() < 0.6 ? 2 : 1;
      for (let k = 0; k < gCount; k++) {
        grains.push(px + (rnd() - 0.5) * 2.6, py + (rnd() - 0.5) * 2.6, dist, 0.45 + rnd() * 0.48);
      }
      if ((j === Math.floor(steps * 0.44) || (steps > 18 && j === Math.floor(steps * 0.7))) && rnd() < 0.85) {
        const wSide = rnd() < 0.5 ? -1 : 1;
        growRay(px, py, dir + wSide * (0.75 + rnd() * 0.35), 9 + rnd() * 10, dist, 0.8, compact ? 2 : 1);
      }
    }
    lines.push(Float32Array.from(line));
    endfeet.push({ x: t.x, y: t.y, dist: total });
  });

  // Stellate feathery arbor radiating outward around the soma.
  const rayCount = compact ? 6 : 8;
  const basePhase = rnd() * 6.2832;
  for (let i = 0; i < rayCount; i++) {
    const ang = basePhase + (i / rayCount) * 6.2832 + (rnd() - 0.5) * 0.48;
    const diff = Math.abs(Math.atan2(Math.sin(ang - primaryAngle), Math.cos(ang - primaryAngle)));
    if (targets.length && diff < 0.32) continue;
    const len = (compact ? 22 : 34) + rnd() * (compact ? 14 : 26);
    growRay(x + Math.cos(ang) * 2, y + Math.sin(ang) * 2, ang, len, 2, compact ? 1.1 : 1.35, 0);
  }

  return {
    x,
    y,
    armIndex,
    anchorS: targets[0]?.s ?? 0,
    reach,
    top,
    bottom,
    somaGrains,
    lines,
    grains: Float32Array.from(grains),
    endfeet,
    caLoad: 0,
    caAt: -1,
    endfootFlashAt: -1,
    lastSpikeId: -1,
  };
}

function sampleArmAtS(arm: FrameArm, targetS: number) {
  let idx = 0;
  let best = Math.abs(arm.s[0] - targetS);
  for (let i = 1; i < arm.n; i++) {
    const d = Math.abs(arm.s[i] - targetS);
    if (d < best) { best = d; idx = i; }
  }
  const a = Math.max(0, idx - 2), z = Math.min(arm.n - 1, idx + 2);
  return {
    idx,
    x: arm.x[idx],
    y: arm.y[idx],
    s: arm.s[idx],
    angle: Math.atan2(arm.y[z] - arm.y[a], arm.x[z] - arm.x[a]),
  };
}

function buildPath(width: number, vh: number, sections: { top: number; el: HTMLElement }[], end: number, rooms: Room[], frameSpec?: FrameSpec): Path {
  const rnd = random(4211);
  const edge = Math.max(0, (width - 1550) / 2) + Math.min(56, Math.max(20, width * 0.034));
  const gutter = Math.max(7, edge * 0.45), sway = Math.min(12, gutter * 0.5);
  const small = width < 768;
  const compact = width < 900;
  // The cell body sits just above the first section; its axon leaves sideways.
  const heart = { x: width * 0.5, y: -Math.max(30, vh * 0.05) };
  // Side of the page after each crossing: right first, the story photo is on the left.
  const turnHalf = small ? 76 : 185;
  const turns = sections.map((q, k) => ({ y: q.top, x: k % 2 ? gutter : width - gutter, half: turnHalf }));
  turns[0].half = small ? 68 : 150;
  turns[0].y = heart.y + turns[0].half + 14;

  // Frame geometry surrounding the AskExM inset stage.
  let frameGeom: { fl: number; fr: number; ft: number; fb: number; cx: number; entryY: number; exitY: number; r: number } | undefined;
  let frameK = -1;
  if (frameSpec && frameSpec.sectionIndex >= 0 && frameSpec.sectionIndex < turns.length) {
    const padX = compact ? 5 : Math.min(20, Math.max(10, Math.min(frameSpec.left, width - frameSpec.right) * 0.48));
    const fl = Math.max(5, frameSpec.left - padX);
    const fr = Math.min(width - 5, frameSpec.right + padX);
    const ft = frameSpec.top - (compact ? 10 : 14);
    const fb = frameSpec.bottom + (compact ? 10 : 14);
    const cx = (fl + fr) * 0.5;
    const entryY = ft - (compact ? 18 : 26);
    const exitY = fb + (compact ? 18 : 26);
    const r = Math.min(compact ? 32 : 68, (fr - fl) * 0.22, (fb - ft) * 0.24);
    if (exitY < end - 12 && entryY > 20) {
      frameGeom = { fl, fr, ft, fb, cx, entryY, exitY, r };
      const k = frameSpec.sectionIndex;
      frameK = k;
      let entryHalf = compact ? 64 : 135;
      if (k > 0) {
        const prevEnd = turns[k - 1].y + turns[k - 1].half * 0.45;
        entryHalf = Math.max(48, Math.min(entryHalf, (entryY - prevEnd) * 0.5));
      }
      turns[k] = { y: entryY - entryHalf, x: cx, half: entryHalf };
      if (k + 1 < turns.length) {
        const exitHalf = small ? 68 : 155;
        turns[k + 1] = {
          ...turns[k + 1],
          y: Math.max(turns[k + 1].y, exitY + exitHalf),
          half: exitHalf,
        };
      }
    }
  }

  turns.push({ y: end, x: width / 2, half: small ? 72 : 165 });
  // Gently clamp non-frame turn bands so unusually short sections never cause overlapping kinks.
  for (let i = 0; i < turns.length; i++) {
    if (i === frameK || i === frameK + 1) continue;
    if (i > 0) turns[i].half = Math.min(turns[i].half, Math.max(48, (turns[i].y - turns[i - 1].y) * 0.42));
    if (i < turns.length - 1) turns[i].half = Math.min(turns[i].half, Math.max(48, (turns[i + 1].y - turns[i].y) * 0.42));
  }
  turns[0].y = heart.y + turns[0].half + 14;

  const at = (y: number) => {
    let x = width / 2;
    for (const t of turns) x += (t.x - x) * smoother((y - t.y + t.half) / (2 * t.half));
    return x;
  };
  // 1 in the open space between two sections, 0 beside their content.
  const open = (y: number) => Math.max(...turns.map((t) => ease((t.half * 0.95 - Math.abs(y - t.y)) / (t.half * 0.5))));

  let builtArms: [ReturnType<typeof buildFrameArm>, ReturnType<typeof buildFrameArm>] | undefined;
  let armLen = 0;
  if (frameGeom) {
    builtArms = [
      buildFrameArm(-1, frameGeom, compact, rnd),
      buildFrameArm(1, frameGeom, compact, rnd),
    ];
    armLen = (builtArms[0].totalLen + builtArms[1].totalLen) * 0.5;
    for (const ba of builtArms) {
      const scale = armLen / Math.max(1, ba.totalLen);
      for (let i = 0; i < ba.arm.s.length; i++) ba.arm.s[i] *= scale;
      ba.topCorner.rawS *= scale;
      ba.bottomCorner.rawS *= scale;
    }
  }

  const xs: number[] = [], ys: number[] = [], angles: number[] = [];
  let run = 0, gapStart = -1, gapEnd = -1;
  for (let y = heart.y; y <= end;) {
    if (frameGeom && gapStart < 0 && y >= frameGeom.entryY - 1) {
      xs.push(frameGeom.cx); ys.push(frameGeom.entryY);
      gapStart = xs.length - 1;
      for (let gy = frameGeom.entryY + STEP; gy < frameGeom.exitY; gy += STEP) {
        xs.push(frameGeom.cx); ys.push(gy);
      }
      xs.push(frameGeom.cx); ys.push(frameGeom.exitY);
      gapEnd = xs.length - 1;
      y = frameGeom.exitY + STEP;
      run += frameGeom.exitY - frameGeom.entryY + STEP;
      continue;
    }
    const x = at(y), slope = at(y + 1) - x, l = Math.hypot(1, slope), o = open(y);
    // Wander at right angles to the course, freely only where there is room.
    let off = Math.min(1, run / 90) * drift(run, 1.3) * (sway + (small ? 7 : 24) * o);
    if (frameGeom) {
      off *= Math.min(1, Math.abs(y - frameGeom.entryY) / 55, Math.abs(y - frameGeom.exitY) / 55);
    }
    xs.push(x + off / l); ys.push(Math.min(end, y - (off * slope) / (l * l)));
    y += STEP / l; run += STEP;
  }
  // Endpoint-preserving multi-pass smoothing eliminates micro-kinks across all section turns.
  const smoothRange = (a: number, b: number, passes: number) => {
    if (b - a < 6) return;
    const len = b - a + 1;
    const tx = new Float64Array(len), ty = new Float64Array(len);
    for (let p = 0; p < passes; p++) {
      for (let i = a; i <= b; i++) {
        if (i === a || i === b) { tx[i - a] = xs[i]; ty[i - a] = ys[i]; continue; }
        const wt = Math.min(1, (i - a) / 6, (b - i) / 6) * 0.25;
        tx[i - a] = xs[i] * (1 - 2 * wt) + (xs[i - 1] + xs[i + 1]) * wt;
        ty[i - a] = ys[i] * (1 - 2 * wt) + (ys[i - 1] + ys[i + 1]) * wt;
      }
      for (let i = a; i <= b; i++) { xs[i] = tx[i - a]; ys[i] = ty[i - a]; }
    }
  };
  if (frameGeom && gapStart >= 0 && gapEnd > gapStart) {
    smoothRange(0, gapStart, 12);
    smoothRange(gapEnd, xs.length - 1, 12);
  } else {
    smoothRange(0, xs.length - 1, 12);
  }
  const n = xs.length, s = new Float32Array(n), low = new Float32Array(n), dust = new Float32Array(n * PER * 3);
  for (let i = 0; i < n; i++) {
    if (i) {
      if (frameGeom && gapStart >= 0 && i > gapStart && i <= gapEnd) {
        s[i] = s[gapStart] + armLen * ((ys[i] - frameGeom.entryY) / Math.max(1, frameGeom.exitY - frameGeom.entryY));
      } else {
        s[i] = s[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
      }
    }
    low[i] = i ? Math.max(low[i - 1], ys[i]) : ys[i];
    angles.push(Math.atan2(ys[Math.min(n - 1, i + 2)] - ys[Math.max(0, i - 2)], xs[Math.min(n - 1, i + 2)] - xs[Math.max(0, i - 2)]));
    // The axon thins towards its end and swells a little on the way.
    const thick = (3.6 - 1.5 * (i / n)) * (0.75 + 0.5 * (0.5 + 0.5 * drift(s[i] * 2.2, 4)));
    for (let k = 0; k < PER; k++) {
      const r = (rnd() + rnd() - 1) * thick, a = rnd() * 6.28, o = (i * PER + k) * 3;
      dust[o] = xs[i] + Math.cos(a) * r; dust[o + 1] = ys[i] + Math.sin(a) * r; dust[o + 2] = 0.5 + rnd() * 1.1;
    }
  }

  let frame: Frame | undefined;
  let flankSomas: { x: number; y: number; s: number }[] = [];
  if (frameGeom && builtArms && gapStart >= 0 && gapEnd > gapStart) {
    const sStart = s[gapStart], sEnd = s[gapEnd];
    const corners: FrameCorner[] = [];
    for (const ba of builtArms) {
      corners.push({ x: ba.topCorner.x, y: ba.topCorner.y, s: ba.topCorner.rawS, litAt: -1 });
      corners.push({ x: ba.bottomCorner.x, y: ba.bottomCorner.y, s: ba.bottomCorner.rawS, litAt: -1 });
    }
    const somas: FrameSoma[] = [];
    const sheaths: MyelinSheath[] = [];
    const ranvier: RanvierNode[] = [];
    // Primary top bifurcation soma.
    somas.push(makeFrameSoma(
      -1,
      frameGeom.cx,
      frameGeom.entryY,
      0,
      compact ? 10.5 : 15,
      compact ? 8 : 11,
      0,
      compact ? 54 : 84,
      compact ? 110 : 185,
      rnd,
    ));
    // Flanking upper-arch support somas (slightly asymmetric for organic balance).
    const flankFracs = [0.36, 0.43];
    for (let sIdx = 0; sIdx < 2; sIdx++) {
      const side = sIdx === 0 ? -1 : 1;
      const ba = builtArms[sIdx];
      const pt = sampleArmAtS(ba.arm, ba.topCorner.rawS * flankFracs[sIdx]);
      const fy = pt.y - 2.5;
      flankSomas.push({ x: pt.x, y: fy, s: pt.s });
      somas.push(makeFrameSoma(
        sIdx,
        pt.x,
        fy,
        pt.s,
        compact ? 6.5 : 10,
        compact ? 5.5 : 8,
        pt.angle,
        compact ? 38 : 58,
        compact ? 65 : 110,
        rnd,
      ));
      // Upper-corner relay soma.
      const topC = corners[sIdx * 2];
      somas.push(makeFrameSoma(
        sIdx,
        topC.x,
        topC.y,
        topC.s,
        compact ? 6.5 : 9.5,
        compact ? 5.5 : 8,
        side * 0.75,
        compact ? 38 : 56,
        compact ? 60 : 100,
        rnd,
      ));
      // Lower-corner ganglion soma.
      const botC = corners[sIdx * 2 + 1];
      somas.push(makeFrameSoma(
        sIdx,
        botC.x,
        botC.y,
        botC.s,
        compact ? 5 : 7,
        compact ? 4.5 : 6.2,
        -side * 0.75,
        compact ? 30 : 46,
        compact ? 45 : 70,
        rnd,
      ));
      // Myelin sheaths & Nodes of Ranvier between unmyelinated somas along this arm.
      const myelin = buildMyelinForArm(
        sIdx,
        ba.arm,
        [
          { s: 0, collar: compact ? 18 : 26 },
          { s: pt.s, collar: compact ? 14 : 20 },
          { s: topC.s, collar: compact ? 14 : 20 },
          { s: botC.s, collar: compact ? 12 : 18 },
          { s: armLen, collar: compact ? 16 : 24 },
        ],
        compact,
        rnd,
      );
      sheaths.push(...myelin.sheaths);
      ranvier.push(...myelin.ranvier);
    }
    // Bottom convergence soma.
    somas.push(makeFrameSoma(
      -1,
      frameGeom.cx,
      frameGeom.exitY,
      armLen,
      compact ? 8.5 : 11.5,
      compact ? 7 : 9.5,
      0,
      compact ? 44 : 68,
      compact ? 80 : 135,
      rnd,
    ));
    frame = {
      sStart,
      sEnd,
      armLen,
      gapStart,
      gapEnd,
      top: frameGeom.entryY - 12,
      bottom: frameGeom.exitY + 12,
      cx: frameGeom.cx,
      entryY: frameGeom.entryY,
      exitY: frameGeom.exitY,
      arms: [builtArms[0].arm, builtArms[1].arm],
      corners,
      somas,
      sheaths,
      ranvier,
      astrocytes: [],
    };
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
    if (frame && i >= frame.gapStart - 10 && i <= frame.gapEnd + 10) {
      i = frame.gapEnd + 11;
      continue;
    }
    const o = open(ys[i]);
    // Beside the content a branch must stay in the margin; in the gaps it may spread.
    const inside = (x: number, y: number) => x > 2 && x < width - 2 && (open(y) > 0.2 || x < edge * 0.92 || x > width - edge * 0.92);
    const length = o > 0.4 ? (small ? 45 : 95) + rnd() * (small ? 60 : 190) : 26 + rnd() * 60;
    const b = growBranch({ x: xs[i], y: ys[i], s: s[i], dir: angles[i] }, length, inside, rnd);
    if (b.grains.length > 32) branches.push(b);
    i += Math.round((o > 0.4 ? (small ? 55 : 80) + rnd() * (small ? 60 : 150) : 130 + rnd() * 230) / STEP);
  }

  // Curated organic tendrils growing strictly outside the AskExM inset stage.
  if (frame && frameSpec && frameGeom && builtArms) {
    const maxReachY = compact ? 72 : 120;
    const outsideStage = (x: number, y: number) =>
      x > 3 && x < width - 3 &&
      y > frameSpec.top - maxReachY && y < frameSpec.bottom + maxReachY &&
      !(x > frameSpec.left + 14 && x < frameSpec.right - 14 && y > frameSpec.top + 14 && y < frameSpec.bottom - 14);
    const addTendril = (x: number, y: number, relS: number, dir: number, length: number, thick: number, depth: number, turn: number) => {
      const b = growBranch({ x, y, s: frame!.sStart + relS, dir }, length, outsideStage, rnd, undefined, { turn, thick, depth });
      if (b.grains.length > 20) branches.push(b);
    };
    for (let sIdx = 0; sIdx < 2; sIdx++) {
      const side = sIdx === 0 ? -1 : 1;
      const arm = frame.arms[sIdx];
      const ba = builtArms[sIdx];
      const flank = flankSomas[sIdx];
      const topCorner = frame.corners[sIdx * 2];
      const botCorner = frame.corners[sIdx * 2 + 1];

      // 1. From the primary top bifurcation soma.
      addTendril(
        frameGeom.cx, frameGeom.entryY, 0,
        side > 0 ? -0.22 : -Math.PI + 0.22,
        compact ? 55 + rnd() * 25 : 130 + rnd() * 75,
        compact ? 1.45 : 2.1,
        compact ? 3 : 4,
        -side * (0.18 + rnd() * 0.2),
      );
      addTendril(
        frameGeom.cx, frameGeom.entryY, 0,
        -Math.PI / 2 + side * (0.48 + rnd() * 0.18),
        compact ? 38 + rnd() * 18 : 65 + rnd() * 35,
        compact ? 1.2 : 1.55,
        3,
        side * (0.28 + rnd() * 0.22),
      );

      // 2. From each flanking upper-arch support soma.
      if (flank) {
        addTendril(
          flank.x, flank.y, flank.s,
          side > 0 ? -0.28 : -Math.PI + 0.28,
          compact ? 50 + rnd() * 24 : 115 + rnd() * 65,
          compact ? 1.3 : 1.85,
          compact ? 3 : 4,
          -side * (0.15 + rnd() * 0.2),
        );
        addTendril(
          flank.x, flank.y, flank.s,
          side > 0 ? -Math.PI + 0.36 : -0.36,
          compact ? 40 + rnd() * 20 : 80 + rnd() * 48,
          compact ? 1.15 : 1.5,
          3,
          side * (0.22 + rnd() * 0.2),
        );
        if (!compact) {
          addTendril(
            flank.x, flank.y, flank.s,
            side > 0 ? -0.06 : -Math.PI + 0.06,
            70 + rnd() * 45,
            1.3,
            3,
            -side * 0.14,
          );
        }
      }

      // 3. From top-left and top-right corner relay somas.
      addTendril(
        topCorner.x, topCorner.y, topCorner.s,
        Math.atan2(-0.78, side * 1.05),
        compact ? 38 + rnd() * 20 : 85 + rnd() * 55,
        compact ? 1.25 : 1.8,
        compact ? 2 : 4,
        -side * 0.28,
      );
      addTendril(
        topCorner.x, topCorner.y, topCorner.s,
        side > 0 ? -Math.PI + 0.18 : -0.18,
        compact ? 36 + rnd() * 18 : 85 + rnd() * 50,
        compact ? 1.15 : 1.5,
        3,
        side * 0.18,
      );
      if (!compact) {
        addTendril(
          topCorner.x, topCorner.y, topCorner.s,
          Math.atan2(1.0, side * 0.45),
          75 + rnd() * 50,
          1.45,
          3,
          -side * 0.22,
        );
      }

      // 4. Staggered collateral branches along left and right vertical walls.
      if (width >= 900 && frameSpec.left > 16) {
        for (const frac of [0.28, 0.42, 0.56, 0.70]) {
          const idx = Math.round(arm.n * frac);
          addTendril(
            arm.x[idx], arm.y[idx], arm.s[idx],
            Math.atan2(0.85, side * 0.55),
            55 + rnd() * 55,
            1.3 + rnd() * 0.3,
            3,
            (rnd() < 0.5 ? -1 : 1) * 0.28,
          );
        }
      }

      // 5. From bottom-left and bottom-right corner ganglion somas.
      addTendril(
        botCorner.x, botCorner.y, botCorner.s,
        Math.atan2(0.78, side * 1.05),
        compact ? 32 + rnd() * 18 : 72 + rnd() * 44,
        compact ? 1.15 : 1.6,
        compact ? 2 : 3,
        side * 0.28,
      );
      if (!compact) {
        addTendril(
          botCorner.x, botCorner.y, botCorner.s,
          side > 0 ? Math.PI - 0.18 : 0.18,
          70 + rnd() * 44,
          1.35,
          3,
          -side * 0.2,
        );
      }

      // 6. Along the bottom arch & from the bottom convergence soma.
      const lowerArch = sampleArmAtS(arm, frame.armLen - ba.topCorner.rawS * 0.42);
      addTendril(
        lowerArch.x, lowerArch.y, lowerArch.s,
        side > 0 ? 0.26 : Math.PI - 0.26,
        compact ? 40 + rnd() * 20 : 90 + rnd() * 55,
        compact ? 1.2 : 1.6,
        3,
        side * 0.2,
      );
      addTendril(
        frameGeom.cx, frameGeom.exitY, frame.armLen,
        side > 0 ? 0.35 : Math.PI - 0.35,
        compact ? 36 + rnd() * 18 : 68 + rnd() * 42,
        compact ? 1.15 : 1.5,
        3,
        side * 0.22,
      );
    }

    // Biologically coupled protoplasmic astrocytes anchored to nearby Nodes of Ranvier.
    const placeAstroNear = (armIdx: number, candX: number, candY: number) => {
      const ax = Math.max(18, Math.min(width - 18, candX));
      const ay = Math.max(frameSpec.top - maxReachY + 24, Math.min(frameSpec.bottom + maxReachY - 24, candY));
      if (!outsideStage(ax, ay)) return;
      const nodesOnArm = frame!.ranvier
        .filter((rn) => rn.armIndex === armIdx)
        .map((rn) => ({ x: rn.x, y: rn.y, s: rn.s, d: Math.hypot(rn.x - ax, rn.y - ay) }))
        .sort((a, b) => a.d - b.d);
      let targets: { x: number; y: number; s: number }[];
      if (nodesOnArm.length) {
        targets = [{ x: nodesOnArm[0].x, y: nodesOnArm[0].y, s: nodesOnArm[0].s }];
        if (!compact && nodesOnArm.length > 1 && nodesOnArm[1].d < 115) {
          targets.push({ x: nodesOnArm[1].x, y: nodesOnArm[1].y, s: nodesOnArm[1].s });
        }
      } else {
        const cornerFallback = frame!.somas
          .filter((fs) => fs.armIndex === armIdx)
          .sort((a, b) => Math.hypot(a.x - ax, a.y - ay) - Math.hypot(b.x - ax, b.y - ay))[0];
        if (!cornerFallback) return;
        targets = [{ x: cornerFallback.x, y: cornerFallback.y, s: cornerFallback.s }];
      }
      frame!.astrocytes.push(buildAstrocyte(ax, ay, armIdx, targets, outsideStage, compact, rnd));
    };

    if (compact) {
      placeAstroNear(1, frameGeom.fr - (frameGeom.fr - frameGeom.cx) * 0.3, frameGeom.ft - 28);
      placeAstroNear(1, frameGeom.fr - (frameGeom.fr - frameGeom.cx) * 0.34, frameGeom.fb + 28);
    } else {
      placeAstroNear(0, frameGeom.fl + (frameGeom.cx - frameGeom.fl) * 0.34, frameGeom.ft - 42);
      placeAstroNear(1, frameGeom.fr - (frameGeom.fr - frameGeom.cx) * 0.3, frameGeom.ft - 44);
      placeAstroNear(0, frameGeom.fl + (frameGeom.cx - frameGeom.fl) * 0.3, frameGeom.fb + 42);
      placeAstroNear(1, frameGeom.fr - (frameGeom.fr - frameGeom.cx) * 0.34, frameGeom.fb + 44);
      if (width >= 1024 && frameSpec.left >= 34 && width - frameSpec.right >= 34) {
        placeAstroNear(
          0,
          Math.max(20, frameGeom.fl - Math.min(34, frameGeom.fl * 0.48)),
          frameGeom.ft + (frameGeom.fb - frameGeom.ft) * 0.44,
        );
        placeAstroNear(
          1,
          Math.min(width - 20, frameGeom.fr + Math.min(34, (width - frameGeom.fr) * 0.48)),
          frameGeom.ft + (frameGeom.fb - frameGeom.ft) * 0.56,
        );
      }
    }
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
  const nodes: Node[] = sections.map((q, k) =>
    frame && frameSpec && k === frameSpec.sectionIndex
      ? { s: frame.sStart, x: frame.cx, y: frame.entryY, litAt: -1, el: q.el }
      : node(q.top, q.el),
  );
  if (frame) nodes.push({ s: frame.sEnd, x: frame.cx, y: frame.exitY, litAt: -1, el: null });
  nodes.push(node(end, null));
  return { x: Float32Array.from(xs), y: Float32Array.from(ys), low, s, n, dust, nodes, branches, soma, frame };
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
    let framePulses: { s: number; power: number }[] = [];
    const MYELIN = { fill: '196,136,238', rim: '216,166,248', dust: '#dbaeff', flash: '#faf0ff', unlitFill: '142,138,226', unlitDust: '#a2a0ea' };
    let spikeSeq = 0;
    let spikes: { id: number; s: number; speed: number; power: number; armMask: number }[] = [];
    let nextSpikeIn = 1.1;

    const index = (arr: Float32Array, v: number) => {
      let a = 0, b = arr.length - 1;
      while (a < b) { const m = (a + b) >> 1; if (arr[m] < v) a = m + 1; else b = m; }
      return a;
    };

    const measure = () => {
      const listRect = list.getBoundingClientRect();
      const base = listRect.top;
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
      const sections = kids.slice(0, -1).map((el) => ({ el, top: el.getBoundingClientRect().top - base }));
      const frameEl = list.querySelector<HTMLElement>('[data-axon-frame]');
      let frameSpec: FrameSpec | undefined;
      if (frameEl) {
        const sectionIndex = sections.findIndex((q) => q.el === frameEl || q.el.contains(frameEl));
        if (sectionIndex >= 0) {
          const fr = frameEl.getBoundingClientRect();
          frameSpec = {
            left: fr.left - listRect.left,
            right: fr.right - listRect.left,
            top: fr.top - base,
            bottom: fr.bottom - base,
            sectionIndex,
          };
        }
      }
      const old = new Map(path?.nodes.map((n) => [n.el, n.litAt]));
      const share = path && path.n ? tip / path.s[path.n - 1] : 0;
      path = buildPath(w, h, sections, foot.getBoundingClientRect().top - base, rooms, frameSpec);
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

    const stampAstro = (a: Astrocyte, look: 'calm' | 'dark', paint: (c: CanvasRenderingContext2D) => void) => {
      let left = a.x - 10, right = a.x + 10;
      for (let i = 0; i < a.grains.length; i += 4) {
        left = Math.min(left, a.grains[i]);
        right = Math.max(right, a.grains[i]);
      }
      for (const ef of a.endfeet) {
        left = Math.min(left, ef.x);
        right = Math.max(right, ef.x);
      }
      left = Math.floor(left - 12);
      const up = Math.floor(a.top - 12);
      const k = Math.min(window.devicePixelRatio || 1, 1.5);
      let c = a[look];
      if (!c) {
        c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil((right + 12 - left) * k));
        c.height = Math.max(1, Math.ceil((a.bottom + 12 - up) * k));
        const p = c.getContext('2d');
        if (p) {
          p.scale(k, k);
          p.translate(-left, -up);
          p.globalCompositeOperation = 'lighter';
          p.lineCap = 'round';
          paint(p);
        }
        a[look] = c;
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
      const { x, y, s, dust, frame } = path;
      const tipAt = index(s, tip);
      // Advance AskExM scan-synced pulses & saltatory action-potential spikes along both frame arms.
      if (!still && frame && framePulses.length) {
        for (const fp of framePulses) fp.s += dt * 760;
        framePulses = framePulses.filter((fp) => fp.s <= frame.armLen + 260);
      }
      if (!still && frame) {
        for (const sp of spikes) sp.s += dt * sp.speed;
        spikes = spikes.filter((sp) => sp.s <= frame.armLen + sp.speed * 0.95);
        if (tip - frame.sStart > 60) {
          nextSpikeIn -= dt;
          if (nextSpikeIn <= 0) {
            const armMask = Math.random() < 0.65 ? 3 : (Math.random() < 0.5 ? 1 : 2);
            if (spikes.length >= 5) spikes.shift();
            spikes.push({
              id: ++spikeSeq,
              s: 0,
              speed: w < 900 ? 760 : 1080,
              power: 0.85 + Math.random() * 0.35,
              armMask,
            });
            nextSpikeIn = 1.8 + Math.random() * 1.9;
          }
        }
      }
      const apWave = (posS: number, armIndex: number) => {
        if (still || !spikes.length) return { flash: 0, dip: 0 };
        let maxFlash = 0, maxDip = 0;
        for (const sp of spikes) {
          if (armIndex >= 0 && (sp.armMask & (1 << armIndex)) === 0) continue;
          const t = (sp.s - posS) / sp.speed;
          if (t <= 0 || t >= 0.95) continue;
          const fl = (t < 0.04 ? ease(t / 0.04) : Math.exp(-(t - 0.04) / 0.085)) * sp.power;
          const dp = t > 0.14 ? 0.46 * Math.exp(-(t - 0.22) / 0.26) * ease((t - 0.14) / 0.1) : 0;
          if (fl > maxFlash) maxFlash = fl;
          if (dp > maxDip) maxDip = dp;
        }
        return { flash: maxFlash, dip: maxDip };
      };
      const line = (a: number, b: number, style: string, width: number) => {
        if (b <= a) return;
        ctx.beginPath(); ctx.moveTo(x[a], y[a]);
        for (let i = a + 1; i <= b; i++) ctx.lineTo(x[i], y[i]);
        ctx.strokeStyle = style; ctx.lineWidth = width; ctx.stroke();
      };
      const drawTrunkRange = (a: number, b: number) => {
        if (b <= a) return;
        line(Math.max(a, tipAt), b, 'rgba(128,163,255,0.13)', 1);
        line(a, Math.min(b, tipAt), 'rgba(240,192,124,0.10)', 6);
        line(a, Math.min(b, tipAt), 'rgba(240,200,140,0.34)', 1);
        for (let i = a; i <= b; i++) {
          const behind = tip - s[i], in0 = tip > 0.5 ? 1 : Math.min(1, born * 1.5);
          let al: number;
          if (behind < 0) { ctx.fillStyle = '#80a3ff'; al = 0.3; }
          else {
            const wave = Math.exp(-behind / 170), p = pulse > s[i] ? Math.exp(-(pulse - s[i]) / 60) : 0;
            ctx.fillStyle = wave + p > 0.45 ? '#ffedd1' : '#f0c07c';
            al = 0.34 + 0.66 * Math.min(1, wave + p);
          }
          ctx.globalAlpha = al * in0;
          for (let k = 0; k < PER; k++) { const o = (i * PER + k) * 3, z = dust[o + 2]; ctx.fillRect(dust[o], dust[o + 1], z, z); }
        }
      };
      if (frame && frame.gapStart >= 0 && frame.gapEnd > frame.gapStart) {
        if (from < frame.gapStart) drawTrunkRange(from, Math.min(to, frame.gapStart));
        if (to > frame.gapEnd) drawTrunkRange(Math.max(from, frame.gapEnd), to);
      } else {
        drawTrunkRange(from, to);
      }

      // Bifurcated organic neuron frame around AskExM.
      if (frame && frame.bottom + 80 > top && frame.top - 80 < top + h) {
        const fTip = tip - frame.sStart;
        const compactFrame = w < 900;
        const makeLineStyle = (rgb: string, baseA: number) => {
          if (!compactFrame) return `rgba(${rgb},${baseA})`;
          const g = ctx.createLinearGradient(0, frame.entryY, 0, frame.exitY);
          g.addColorStop(0, `rgba(${rgb},${baseA})`);
          g.addColorStop(0.16, `rgba(${rgb},${baseA})`);
          g.addColorStop(0.32, `rgba(${rgb},${(baseA * 0.28).toFixed(3)})`);
          g.addColorStop(0.68, `rgba(${rgb},${(baseA * 0.28).toFixed(3)})`);
          g.addColorStop(0.84, `rgba(${rgb},${baseA})`);
          g.addColorStop(1, `rgba(${rgb},${baseA})`);
          return g;
        };
        const unlitStyle = makeLineStyle('128,163,255', 0.14);
        const auraStyle = makeLineStyle('240,192,124', 0.11);
        const coreStyle = makeLineStyle('240,200,140', 0.38);
        const armLine = (arm: FrameArm, a: number, b: number, style: string | CanvasGradient, lw: number) => {
          if (b <= a) return;
          ctx.beginPath(); ctx.moveTo(arm.x[a], arm.y[a]);
          for (let i = a + 1; i <= b; i++) ctx.lineTo(arm.x[i], arm.y[i]);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = style; ctx.lineWidth = lw; ctx.stroke();
        };
        const trunkPulseRel = pulse >= 0 ? pulse - frame.sStart : -1;
        for (let armIdx = 0; armIdx < 2; armIdx++) {
          const arm = frame.arms[armIdx];
          const split = index(arm.s, fTip);
          if (fTip < 0) armLine(arm, 0, arm.n - 1, unlitStyle, 1);
          else {
            armLine(arm, split, arm.n - 1, unlitStyle, 1);
            armLine(arm, 0, split, auraStyle, 5.5);
            armLine(arm, 0, split, coreStyle, 1.1);
          }
          for (let i = 0; i < arm.n; i++) {
            const py = arm.y[i];
            if (py < top - 24 || py > top + h + 24) continue;
            const armS = arm.s[i], behind = fTip - armS, aa = arm.alpha[i];
            let al: number;
            if (behind < 0) {
              ctx.fillStyle = '#80a3ff';
              al = 0.3 * aa;
            } else {
              let heat = Math.exp(-behind / 170);
              if (trunkPulseRel > armS) heat += Math.exp(-(trunkPulseRel - armS) / 65);
              for (const fp of framePulses) {
                if (fp.s > armS) heat += fp.power * Math.exp(-(fp.s - armS) / 85);
              }
              let dim = 1;
              if (!still) {
                const ap = apWave(armS, armIdx);
                heat += ap.flash * 1.1;
                dim = Math.max(0.28, 1 - ap.dip * 1.25);
              }
              ctx.fillStyle = heat > 0.42 ? '#ffedd1' : '#f0c07c';
              al = (0.34 + 0.66 * Math.min(1, heat)) * dim * aa;
            }
            ctx.globalAlpha = al;
            for (let k = 0; k < PER; k++) {
              const o = (i * PER + k) * 3, z = arm.dust[o + 2];
              ctx.fillRect(arm.dust[o], arm.dust[o + 1], z, z);
            }
          }
        }
        // Orchid myelin sheaths & Nodes of Ranvier.
        for (const sh of frame.sheaths) {
          if (sh.maxY < top - 30 || sh.minY > top + h + 30) continue;
          const lit = fTip >= sh.s0;
          const ap = lit && !still ? apWave(sh.sMid, sh.armIndex) : { flash: 0, dip: 0 };
          ctx.beginPath();
          ctx.moveTo(sh.lx[0], sh.ly[0]);
          for (let j = 1; j < sh.lx.length; j++) ctx.lineTo(sh.lx[j], sh.ly[j]);
          for (let j = sh.rx.length - 1; j >= 0; j--) ctx.lineTo(sh.rx[j], sh.ry[j]);
          ctx.closePath();
          ctx.globalAlpha = 1;
          ctx.fillStyle = lit
            ? `rgba(${MYELIN.fill},${(Math.max(0.06, 0.13 + 0.15 * ap.flash - 0.03 * ap.dip) * sh.alpha).toFixed(3)})`
            : `rgba(${MYELIN.unlitFill},${(0.075 * sh.alpha).toFixed(3)})`;
          ctx.fill();
          ctx.lineWidth = 0.75;
          ctx.strokeStyle = lit
            ? `rgba(${MYELIN.rim},${(Math.max(0.08, 0.18 + 0.28 * ap.flash - 0.05 * ap.dip) * sh.alpha).toFixed(3)})`
            : `rgba(${MYELIN.unlitFill},${(0.1 * sh.alpha).toFixed(3)})`;
          ctx.stroke();
          ctx.fillStyle = lit ? (ap.flash > 0.3 ? MYELIN.flash : MYELIN.dust) : MYELIN.unlitDust;
          ctx.globalAlpha = lit
            ? Math.max(0.2, 0.42 + 0.48 * ap.flash - 0.09 * ap.dip) * sh.alpha
            : 0.26 * sh.alpha;
          for (let g = 0; g < sh.grains.length; g += 3) {
            ctx.fillRect(sh.grains[g], sh.grains[g + 1], sh.grains[g + 2], sh.grains[g + 2]);
          }
        }
        for (const rn of frame.ranvier) {
          if (rn.y < top - 40 || rn.y > top + h + 40) continue;
          if (fTip < rn.s) {
            ctx.fillStyle = '#80a3ff';
            ctx.globalAlpha = 0.25 * rn.alpha;
            ctx.beginPath(); ctx.arc(rn.x, rn.y, 1.5, 0, 6.2832); ctx.fill();
            continue;
          }
          const ap = !still ? apWave(rn.s, rn.armIndex) : { flash: 0, dip: 0 };
          ctx.fillStyle = '#f0c07c';
          ctx.globalAlpha = Math.max(0.18, 0.55 - 0.3 * ap.dip) * rn.alpha;
          ctx.beginPath(); ctx.arc(rn.x, rn.y, 2.0, 0, 6.2832); ctx.fill();
          if (ap.flash > 0.06) {
            const r = 14 + 22 * ap.flash;
            const glow = ctx.createRadialGradient(rn.x, rn.y, 0, rn.x, rn.y, r);
            glow.addColorStop(0, `rgba(255,250,232,${Math.min(0.92, 0.72 * ap.flash) * rn.alpha})`);
            glow.addColorStop(0.32, `rgba(246,200,128,${Math.min(0.55, 0.38 * ap.flash) * rn.alpha})`);
            glow.addColorStop(1, 'rgba(240,160,90,0)');
            ctx.globalAlpha = 1; ctx.fillStyle = glow; ctx.fillRect(rn.x - r, rn.y - r, r * 2, r * 2);
            ctx.fillStyle = '#ffffff';
            ctx.globalAlpha = Math.min(1, 0.85 * ap.flash) * rn.alpha;
            ctx.beginPath(); ctx.arc(rn.x, rn.y, 1.6 + 1.8 * ap.flash, 0, 6.2832); ctx.fill();
          }
        }
        // Supporting neuron somas along the bifurcation, arches, corners, and convergence.
        for (const fs of frame.somas) {
          if (fs.y < top - fs.glowR - 20 || fs.y > top + h + fs.glowR + 20) continue;
          const on = fTip >= fs.s - 2;
          if (on && fs.litAt < 0) fs.litAt = still ? 0 : time;
          if (!on && fs.litAt >= 0 && fs.s - fTip > 50) fs.litAt = -1;
          if (!on) {
            const r = fs.glowR * 0.65;
            const glow = ctx.createRadialGradient(fs.x, fs.y, 0, fs.x, fs.y, r);
            glow.addColorStop(0, 'rgba(128,163,255,0.14)');
            glow.addColorStop(1, 'rgba(128,163,255,0)');
            ctx.globalAlpha = 1; ctx.fillStyle = glow; ctx.fillRect(fs.x - r, fs.y - r, r * 2, r * 2);
            ctx.fillStyle = '#80a3ff';
            ctx.globalAlpha = 0.36;
            for (let i = 0; i < fs.grains.length; i += 3) {
              ctx.fillRect(fs.grains[i], fs.grains[i + 1], fs.grains[i + 2], fs.grains[i + 2]);
            }
            continue;
          }
          const age = time - fs.litAt;
          let shimmer = 0;
          if (trunkPulseRel > fs.s) shimmer = Math.max(shimmer, 0.35 * Math.exp(-(trunkPulseRel - fs.s) / 70));
          for (const fp of framePulses) {
            if (fp.s > fs.s) shimmer = Math.max(shimmer, 0.48 * fp.power * Math.exp(-(fp.s - fs.s) / 85));
          }
          const ap = !still ? apWave(fs.s, fs.armIndex) : { flash: 0, dip: 0 };
          const dim = !still ? Math.max(0.26, 1 - ap.dip * 1.4) : 1;
          const beat = (still ? 0 : Math.exp(-age * 1.9)) + shimmer + ap.flash * 1.15;
          const r = fs.glowR * (1 + 0.22 * Math.min(1.15, beat));
          const v = Math.min(0.92, (0.36 + 0.42 * beat) * dim);
          const glow = ctx.createRadialGradient(fs.x, fs.y, 0, fs.x, fs.y, r);
          glow.addColorStop(0, `rgba(255,222,168,${v})`);
          glow.addColorStop(0.18, `rgba(244,180,104,${v * 0.48})`);
          glow.addColorStop(0.5, `rgba(200,110,66,${v * 0.14})`);
          glow.addColorStop(1, 'rgba(120,60,60,0)');
          ctx.globalAlpha = 1; ctx.fillStyle = glow; ctx.fillRect(fs.x - r, fs.y - r, r * 2, r * 2);
          ctx.fillStyle = beat > 0.35 ? '#fff3dd' : '#f6cf93';
          ctx.globalAlpha = Math.min(0.98, (0.68 + 0.27 * beat) * dim);
          for (let i = 0; i < fs.grains.length; i += 3) {
            ctx.fillRect(fs.grains[i], fs.grains[i + 1], fs.grains[i + 2], fs.grains[i + 2]);
          }
        }
        // Smart neuro-glial astrocytes sensing spikes and firing slow radial Ca2+ waves.
        if (frame.astrocytes.length) {
          for (const astro of frame.astrocytes) {
            if (astro.bottom < top - 50 || astro.top > top + h + 50) continue;
            const on = fTip >= astro.anchorS - 12;
            if (!on) {
              stampAstro(astro, 'dark', (p) => {
                p.strokeStyle = '#7b92e8';
                p.lineWidth = 0.85;
                p.globalAlpha = 0.09;
                for (const l of astro.lines) {
                  p.beginPath();
                  p.moveTo(l[0], l[1]);
                  for (let i = 3; i < l.length; i += 3) p.lineTo(l[i], l[i + 1]);
                  p.stroke();
                }
                p.fillStyle = '#7b92e8';
                p.globalAlpha = 0.24;
                for (let i = 0; i < astro.grains.length; i += 4) {
                  const z = astro.grains[i + 3];
                  p.fillRect(astro.grains[i], astro.grains[i + 1], z, z);
                }
                p.globalAlpha = 0.35;
                for (let i = 0; i < astro.somaGrains.length; i += 3) {
                  const z = astro.somaGrains[i + 2];
                  p.fillRect(astro.somaGrains[i], astro.somaGrains[i + 1], z, z);
                }
              });
              continue;
            }

            if (!still) {
              for (const sp of spikes) {
                if ((sp.armMask & (1 << astro.armIndex)) === 0) continue;
                if (sp.s >= astro.anchorS && sp.id > astro.lastSpikeId) {
                  astro.lastSpikeId = sp.id;
                  astro.endfootFlashAt = time;
                  astro.caLoad += sp.power >= 1.2 ? 0.72 : 0.44;
                }
              }
              if (astro.caLoad >= 1 && (astro.caAt < 0 || time - astro.caAt > 3.6)) {
                astro.caLoad = 0;
                astro.caAt = time;
                for (const other of frame.astrocytes) {
                  if (other === astro) continue;
                  if (other.armIndex === astro.armIndex || Math.hypot(other.x - astro.x, other.y - astro.y) < 420) {
                    other.caLoad = Math.min(0.92, other.caLoad + 0.3);
                  }
                }
              }
            }

            stampAstro(astro, 'calm', (p) => {
              p.strokeStyle = '#b59eff';
              p.lineWidth = 0.9;
              p.globalAlpha = 0.15;
              for (const l of astro.lines) {
                p.beginPath();
                p.moveTo(l[0], l[1]);
                for (let i = 3; i < l.length; i += 3) p.lineTo(l[i], l[i + 1]);
                p.stroke();
              }
              p.fillStyle = '#b59eff';
              p.globalAlpha = 0.34;
              for (let i = 0; i < astro.grains.length; i += 4) {
                const z = astro.grains[i + 3];
                p.fillRect(astro.grains[i], astro.grains[i + 1], z, z);
              }
              p.fillStyle = '#d4c4ff';
              p.globalAlpha = 0.62;
              for (let i = 0; i < astro.somaGrains.length; i += 3) {
                const z = astro.somaGrains[i + 2];
                p.fillRect(astro.somaGrains[i], astro.somaGrains[i + 1], z, z);
              }
              p.fillStyle = '#c8b5ff';
              p.globalAlpha = 0.45;
              for (const ef of astro.endfeet) {
                p.beginPath();
                p.arc(ef.x, ef.y, 2.0, 0, 6.2832);
                p.fill();
              }
            });

            // Soft resting soma halo.
            const restR = compactFrame ? 20 : 28;
            const restGlow = ctx.createRadialGradient(astro.x, astro.y, 0, astro.x, astro.y, restR);
            restGlow.addColorStop(0, 'rgba(182,156,255,0.18)');
            restGlow.addColorStop(1, 'rgba(140,120,240,0)');
            ctx.globalAlpha = 1;
            ctx.fillStyle = restGlow;
            ctx.fillRect(astro.x - restR, astro.y - restR, restR * 2, restR * 2);

            // Brief perinodal endfoot shimmer when a neuronal spike crosses anchorS.
            if (!still && astro.endfootFlashAt >= 0) {
              const efAge = time - astro.endfootFlashAt;
              if (efAge < 0.7) {
                const efA = Math.exp(-efAge * 4.5);
                for (const ef of astro.endfeet) {
                  const er = 14;
                  const eg = ctx.createRadialGradient(ef.x, ef.y, 0, ef.x, ef.y, er);
                  eg.addColorStop(0, `rgba(232,222,255,${(0.68 * efA).toFixed(3)})`);
                  eg.addColorStop(0.45, `rgba(176,162,255,${(0.28 * efA).toFixed(3)})`);
                  eg.addColorStop(1, 'rgba(140,120,240,0)');
                  ctx.globalAlpha = 1;
                  ctx.fillStyle = eg;
                  ctx.fillRect(ef.x - er, ef.y - er, er * 2, er * 2);
                }
              }
            }

            // Slow radial Ca2+ wave propagating outward from the astrocyte soma.
            if (!still && astro.caAt >= 0) {
              const age = time - astro.caAt;
              if (age >= 3.4) {
                astro.caAt = -1;
              } else {
                const front = age * 72;
                const env = Math.min(1, age / 0.25) * Math.exp(-age / 1.9);
                const caR = (compactFrame ? 32 : 46) * (1 + 0.2 * env);
                const caGlow = ctx.createRadialGradient(astro.x, astro.y, 0, astro.x, astro.y, caR);
                caGlow.addColorStop(0, `rgba(232,224,255,${(0.56 * env).toFixed(3)})`);
                caGlow.addColorStop(0.4, `rgba(166,218,255,${(0.24 * env).toFixed(3)})`);
                caGlow.addColorStop(1, 'rgba(120,160,255,0)');
                ctx.globalAlpha = 1;
                ctx.fillStyle = caGlow;
                ctx.fillRect(astro.x - caR, astro.y - caR, caR * 2, caR * 2);

                const g = astro.grains;
                for (let i = 0; i < g.length; i += 4) {
                  const delta = Math.abs(g[i + 2] - front);
                  if (delta >= 42) continue;
                  const wHot = Math.exp(-delta / 22) * env;
                  if (wHot < 0.06) continue;
                  ctx.fillStyle = delta < 14 ? '#d8f4ff' : '#ece4ff';
                  ctx.globalAlpha = Math.min(0.95, wHot * 0.85);
                  const z = g[i + 3] * (1 + wHot * 0.45);
                  ctx.fillRect(g[i], g[i + 1], z, z);
                }

                for (const ef of astro.endfeet) {
                  const efDelta = Math.abs(ef.dist - front);
                  if (efDelta >= 38) continue;
                  const efHot = Math.exp(-efDelta / 20) * env;
                  const er = 16 + efHot * 10;
                  const eg = ctx.createRadialGradient(ef.x, ef.y, 0, ef.x, ef.y, er);
                  eg.addColorStop(0, `rgba(216,244,255,${(0.65 * efHot).toFixed(3)})`);
                  eg.addColorStop(0.5, `rgba(182,156,255,${(0.28 * efHot).toFixed(3)})`);
                  eg.addColorStop(1, 'rgba(140,120,240,0)');
                  ctx.globalAlpha = 1;
                  ctx.fillStyle = eg;
                  ctx.fillRect(ef.x - er, ef.y - er, er * 2, er * 2);
                }
              }
            }
          }
        }
        // Dual moving tip halos racing simultaneously down both arms.
        if (!still && fTip > 4 && fTip < frame.armLen - 4) {
          for (const arm of frame.arms) {
            const idx = index(arm.s, fTip);
            const tx = arm.x[idx], ty = arm.y[idx];
            if (ty < top - 40 || ty > top + h + 40) continue;
            const g = ctx.createRadialGradient(tx, ty, 0, tx, ty, 32);
            g.addColorStop(0, 'rgba(255,237,209,0.92)'); g.addColorStop(0.14, 'rgba(255,205,140,0.5)'); g.addColorStop(1, 'rgba(240,160,90,0)');
            ctx.globalAlpha = 1; ctx.fillStyle = g;
            ctx.fillRect(tx - 32, ty - 32, 64, 64);
          }
        }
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
        const inFrame = !!(frame && b.s >= frame.sStart - 10 && b.s <= frame.sEnd + 10);
        const front = b.litAt < 0 ? tip - b.s : still ? 1e5 : Math.max(tip - b.s, (time - b.litAt) * 460), echo = pulse - b.s;
        const heat = (d: number) => {
          let v = (front > d ? Math.exp(-(front - d) / 130) : 0) + (echo > d && front > d ? 0.8 * Math.exp(-(echo - d) / 50) : 0);
          if (inFrame && frame && front > d) {
            for (const fp of framePulses) {
              const rel = fp.s - (b.s - frame.sStart);
              if (rel > d) v += 0.72 * fp.power * Math.exp(-(rel - d) / 55);
            }
            if (spikes.length) {
              const ap = apWave(b.s - frame.sStart + d, -1);
              v += ap.flash * 0.85;
            }
          }
          return Math.min(1, v);
        };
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
          if (front > b.reach + 400 && !(echo > 0 && echo < b.reach + 200) && !(inFrame && (framePulses.length || spikes.length))) continue;
          ctx.fillStyle = '#ffedd1';
          for (let i = 0; i < b.grains.length; i += 4) {
            const hot = heat(b.grains[i + 2]);
            if (hot < 0.08) continue;
            ctx.globalAlpha = hot * 0.8; ctx.fillRect(b.grains[i], b.grains[i + 1], b.grains[i + 3], b.grains[i + 3]);
          }
        }
        else whole(ctx, front, heat);
      }

      const inFrameGap = frame && tip >= frame.sStart - 4 && tip <= frame.sEnd + 4;
      if (!still && !inFrameGap && tip > 4 && tip < s[path.n - 1] - 4) {
        const g = ctx.createRadialGradient(x[tipAt], y[tipAt], 0, x[tipAt], y[tipAt], 34);
        g.addColorStop(0, 'rgba(255,237,209,0.95)'); g.addColorStop(0.12, 'rgba(255,205,140,0.55)'); g.addColorStop(1, 'rgba(240,160,90,0)');
        ctx.globalAlpha = Math.min(1, tip / 40); ctx.fillStyle = g;
        ctx.fillRect(x[tipAt] - 34, y[tipAt] - 34, 68, 68);
      }
      ctx.restore();
      if (!still && visible && !document.hidden) raf = requestAnimationFrame(draw);
    };
    const wake = () => { if (!raf && (visible || still)) { last = 0; raf = requestAnimationFrame(draw); } };

    const onAskExmPulse = (e: Event) => {
      if (still || !path?.frame) return;
      const kind = (e as CustomEvent<{ kind?: string }>).detail?.kind;
      const power = kind === 'expand' ? 1.15 : 0.78;
      if (framePulses.length >= 3) framePulses.shift();
      framePulses.push({ s: 0, power });
      if (spikes.length >= 5) spikes.shift();
      spikes.push({
        id: ++spikeSeq,
        s: 0,
        speed: w < 900 ? 820 : 1180,
        power: kind === 'expand' ? 1.3 : 0.98,
        armMask: 3,
      });
      wake();
    };
    window.addEventListener('askexm-pulse', onAskExmPulse);
    const ro = new ResizeObserver(measure);
    ro.observe(list); // sections load lazily and change its height
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
    io.observe(box);
    document.addEventListener('visibilitychange', wake);
    if (still) window.addEventListener('scroll', wake, { passive: true });
    measure();

    return () => {
      window.removeEventListener('askexm-pulse', onAskExmPulse);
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
