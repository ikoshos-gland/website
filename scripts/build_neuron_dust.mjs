// Turns the reconstructed neuron meshes in public/neurons/*_solid.bin into the
// light "dust" clouds drawn by the home page hero (components/hero/).
//
// Every point is sampled on the real mesh surface and carries its distance from
// the cell body measured ALONG the neuron (Dijkstra over mesh edges), so the
// hero shader can run a signal down the actual branches.
//
//   node scripts/build_neuron_dust.mjs
//
// Output (little endian):
//   u32 magic('NDU1') · u32 neuronCount · u32 pointsPerNeuron · u32 reserved
//   per neuron: f32[3] soma · f32 pathLength
//   per neuron: pointsPerNeuron × { i16 x, i16 y, i16 z (/32767), u16 dist (/65535) }
// Points are shuffled, so any prefix of a neuron is an even subsample.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
let seed = 0x4d455254;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function readSolid(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x314d4d4e) throw new Error('bad magic');
  const n = b.readUInt32LE(8);
  const out = [];
  let o = 16;
  for (let i = 0; i < n; i++) {
    const v = b.readUInt32LE(o), t = b.readUInt32LE(o + 4); o += 8;
    const pos = new Float32Array(v * 3);
    for (let k = 0; k < v * 3; k++, o += 2) pos[k] = b.readInt16LE(o) / 32767;
    const idx = new Uint32Array(t * 3);
    const wide = v >= 65536;
    for (let k = 0; k < t * 3; k++, o += wide ? 4 : 2) idx[k] = wide ? b.readUInt32LE(o) : b.readUInt16LE(o);
    out.push({ pos, idx, v, t });
  }
  return out;
}

const d2 = (p, a, b) => (p[a * 3] - p[b * 3]) ** 2 + (p[a * 3 + 1] - p[b * 3 + 1]) ** 2 + (p[a * 3 + 2] - p[b * 3 + 2]) ** 2;

function buildGraph({ pos, idx, v }) {
  const adj = Array.from({ length: v }, () => []);
  const link = (a, b) => { const w = Math.sqrt(d2(pos, a, b)); adj[a].push(b, w); adj[b].push(a, w); };
  for (let i = 0; i < idx.length; i += 3) {
    link(idx[i], idx[i + 1]); link(idx[i + 1], idx[i + 2]); link(idx[i + 2], idx[i]);
  }
  return { adj, link };
}

function components(adj, v) {
  const comp = new Int32Array(v).fill(-1);
  const lists = [];
  for (let s = 0; s < v; s++) {
    if (comp[s] >= 0) continue;
    const list = [s]; comp[s] = lists.length;
    for (let h = 0; h < list.length; h++) {
      const e = adj[list[h]];
      for (let k = 0; k < e.length; k += 2) if (comp[e[k]] < 0) { comp[e[k]] = lists.length; list.push(e[k]); }
    }
    lists.push(list);
  }
  return lists;
}

// Decimation leaves small islands. Attach each one to the closest vertex of what
// is already connected (largest first) so distances stay continuous.
function bridge(mesh, g) {
  const lists = components(g.adj, mesh.v).sort((a, b) => b.length - a.length);
  const C = 0.02, grid = new Map();
  const key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
  const cell = (i) => [0, 1, 2].map((k) => Math.floor(mesh.pos[i * 3 + k] / C));
  const add = (list) => { for (const i of list) { const k = key(...cell(i)); (grid.get(k) ?? grid.set(k, []).get(k)).push(i); } };
  add(lists[0]);
  let dropped = 0;
  for (const list of lists.slice(1)) {
    let best = Infinity, a = -1, b = -1;
    for (const i of list) {
      const [x, y, z] = cell(i);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++)
        for (const j of grid.get(key(x + dx, y + dy, z + dz)) ?? []) { const d = d2(mesh.pos, i, j); if (d < best) { best = d; a = i; b = j; } }
    }
    if (a < 0) { dropped++; continue; }
    g.link(a, b); add(list);
  }
  return { islands: lists.length, dropped };
}

function dijkstra(adj, v, src) {
  const dist = new Float64Array(v).fill(Infinity);
  const hd = [], hi = [];
  const push = (d, i) => {
    let k = hd.length; hd.push(d); hi.push(i);
    while (k) { const p = (k - 1) >> 1; if (hd[p] <= d) break; hd[k] = hd[p]; hi[k] = hi[p]; k = p; }
    hd[k] = d; hi[k] = i;
  };
  const pop = () => {
    const d0 = hd[0], i0 = hi[0], d = hd.pop(), i = hi.pop(), n = hd.length;
    if (n) {
      let k = 0;
      for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && hd[c + 1] < hd[c]) c++; if (hd[c] >= d) break; hd[k] = hd[c]; hi[k] = hi[c]; k = c; }
      hd[k] = d; hi[k] = i;
    }
    return [d0, i0];
  };
  dist[src] = 0; push(0, src);
  while (hd.length) {
    const [d, i] = pop();
    if (d > dist[i]) continue;
    const e = adj[i];
    for (let k = 0; k < e.length; k += 2) { const nd = d + e[k + 1]; if (nd < dist[e[k]]) { dist[e[k]] = nd; push(nd, e[k]); } }
  }
  return dist;
}

// Cell bodies of the three neurons in exr1_solid.bin, read off a rendered
// preview (they are the round blobs at the end of a thin neurite). Snapped to the
// nearest mesh vertex. Update these if the mesh file is ever rebuilt.
const SOMA = [[0.178, 0.317, 0.067], [-0.091, 0.053, 0.229], [0.14, 0.163, 0.156]];
function findSoma({ pos, v }, target) {
  let best = Infinity, soma = 0;
  for (let i = 0; i < v; i++) {
    const d = (pos[i * 3] - target[0]) ** 2 + (pos[i * 3 + 1] - target[1]) ** 2 + (pos[i * 3 + 2] - target[2]) ** 2;
    if (d < best) { best = d; soma = i; }
  }
  if (best > 0.02 ** 2) throw new Error('no mesh near the listed cell body');
  return soma;
}

function sample(mesh, dist, maxDist, count) {
  const { pos, idx, t } = mesh;
  const cum = new Float64Array(t);
  let sum = 0;
  for (let i = 0; i < t; i++) {
    const [a, b, c] = [idx[i * 3], idx[i * 3 + 1], idx[i * 3 + 2]];
    const u = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k]), w = [0, 1, 2].map((k) => pos[c * 3 + k] - pos[a * 3 + k]);
    const ok = Number.isFinite(dist[a]) && Number.isFinite(dist[b]) && Number.isFinite(dist[c]);
    // sqrt-ish weighting: pure area would spend most of the dust on thick trunks
    sum += ok ? Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) ** 0.75 : 0;
    cum[i] = sum;
  }
  const out = Buffer.alloc(count * 8);
  for (let n = 0; n < count; n++) {
    const r = rnd() * sum;
    let lo = 0, hi = t - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
    let u = rnd(), w = rnd(); if (u + w > 1) { u = 1 - u; w = 1 - w; }
    const [a, b, c] = [idx[lo * 3], idx[lo * 3 + 1], idx[lo * 3 + 2]];
    const mix = (q) => q(a) * (1 - u - w) + q(b) * u + q(c) * w;
    for (let k = 0; k < 3; k++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mix((q) => pos[q * 3 + k]))) * 32767), n * 8 + k * 2);
    out.writeUInt16LE(Math.round(Math.min(1, mix((q) => dist[q]) / maxDist) * 65535), n * 8 + 6);
  }
  return out;
}

const meshes = readSolid(path.join(ROOT, 'public/neurons/exr1_solid.bin'));
const ready = meshes.map((m, i) => {
  const g = buildGraph(m);
  const isl = bridge(m, g);
  const soma = findSoma(m, SOMA[i]);
  const dist = dijkstra(g.adj, m.v, soma);
  let max = 0; for (const d of dist) if (Number.isFinite(d) && d > max) max = d;
  const s = [...m.pos.slice(soma * 3, soma * 3 + 3)];
  console.log(`neuron ${i}:`, isl, 'soma', s.map((x) => x.toFixed(3)).join(' '), 'path', max.toFixed(3));
  return { m, dist, max, s };
});
for (const [name, per] of [['dust.bin', 34000], ['dust-lite.bin', 10000]]) {
  const head = Buffer.alloc(16 + ready.length * 16);
  head.writeUInt32LE(0x3155444e, 0); head.writeUInt32LE(ready.length, 4); head.writeUInt32LE(per, 8);
  ready.forEach((r, i) => { r.s.forEach((x, k) => head.writeFloatLE(x, 16 + i * 16 + k * 4)); head.writeFloatLE(r.max, 28 + i * 16); });
  const buf = Buffer.concat([head, ...ready.map((r) => sample(r.m, r.dist, r.max, per))]);
  fs.writeFileSync(path.join(ROOT, 'public/neurons', name), buf);
  console.log(name, (buf.length / 1024).toFixed(0), 'KB');
}
