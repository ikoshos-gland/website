import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, HalfFloatType, InterleavedBuffer,
  InterleavedBufferAttribute, LinearFilter, Mesh, NoBlending, OrthographicCamera, PerspectiveCamera,
  PlaneGeometry, Points, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';

// The home page hero: three real fruit-fly neurons (FlyWire) drawn as light dust.
// Points come from scripts/build_neuron_dust.mjs and carry their distance from the
// cell body along the branches, which is what the signals travel on. The ring in
// the middle is where their arbors meet; scrolling flies the camera through it.

const SCALE = 10;
// Centre of the ring in mesh space, moved to the scene origin.
const RING = [0.004, 0.17, -0.12];
const FOV = 35;

const noise = /* glsl */ `
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p){
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= 0.5; }
    return s;
  }`;

const quadVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Rendered into a tiny target, so the fractal noise costs next to nothing.
const nebulaFrag = /* glsl */ `
  varying vec2 vUv; uniform float uTime, uAspect, uDive; uniform vec2 uLook, uRing;
  ${noise}
  void main(){
    vec2 p = (vUv - uRing) * vec2(uAspect, 1.0);
    float r = length(p);
    vec2 q = p * (1.7 - uDive * 0.7) + uLook * 0.12 + vec2(4.0, 1.0);
    vec2 w = vec2(fbm(q + uTime * 0.012), fbm(q + vec2(5.2, 1.3) - uTime * 0.010));
    float n = fbm(q + 1.9 * w);
    float veil = smoothstep(0.42, 0.95, n + 0.22 * w.x);
    vec3 col = vec3(0.012, 0.014, 0.026);
    col += vec3(0.055, 0.080, 0.180) * veil * smoothstep(1.35, 0.1, r);
    col += vec3(0.120, 0.055, 0.110) * pow(w.y, 3.0) * smoothstep(1.1, 0.2, r);
    // Warm breath behind the ring.
    float ember = exp(-r * 13.0) * (0.5 + n);
    col += vec3(0.62, 0.36, 0.15) * ember * (1.0 - 0.7 * uDive);
    col += vec3(0.060, 0.052, 0.105) * exp(-r * r * 6.0) * (0.4 + n);
    gl_FragColor = vec4(col, 1.0);
  }`;

const backFrag = /* glsl */ `
  varying vec2 vUv; uniform sampler2D uMap; uniform float uFade; ${noise}
  void main(){
    vec3 c = texture2D(uMap, vUv).rgb * uFade;
    c += (hash(gl_FragCoord.xy) - 0.5) / 160.0; // dither: no banding in the dark
    gl_FragColor = vec4(c, 1.0);
  }`;

const starVert = /* glsl */ `
  attribute vec3 aSeed; uniform float uTime, uPx, uFade; varying float vA; varying vec3 vC;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uPx * (1.1 + 2.4 * pow(aSeed.x, 9.0));
    float tw = 0.72 + 0.28 * sin(uTime * (0.4 + aSeed.y * 1.4) + aSeed.z * 6.28);
    vA = uFade * tw * (0.10 + 0.75 * pow(aSeed.x, 4.0));
    vC = mix(vec3(0.72, 0.80, 1.0), vec3(1.0, 0.86, 0.66), step(0.72, aSeed.z));
  }`;
const dotFrag = /* glsl */ `
  varying float vA; varying vec3 vC;
  void main(){
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = vA * smoothstep(1.0, 0.15, d);
    if (a < 0.003) discard;
    gl_FragColor = vec4(vC * a, a);
  }`;

const neuronVert = /* glsl */ `
  attribute float aDist, aHit;
  uniform float uTime, uPx, uFade, uReveal, uPhase, uGain, uSize, uAspect, uMouseOn, uFire, uHit;
  uniform vec2 uMouse; uniform vec3 uTint;
  varying float vA; varying vec3 vC;
  float h(float n){ return fract(sin(n) * 43758.5453); }
  void main(){
    float id = dot(position, vec3(127.1, 311.7, 74.7)) * 40.0;
    vec3 rnd = vec3(h(id), h(id + 1.7), h(id + 4.1));

    // Growth: each neuron condenses out of loose dust, cell body first.
    float grown = smoothstep(0.0, 0.32, uReveal * 1.32 - aDist);
    vec3 drift = (rnd - 0.5);
    vec3 p = position + drift * (1.0 - grown) * (0.10 + 0.25 * rnd.x);
    p += 0.0016 * sin(uTime * 0.6 + position.yzx * 34.0 + uPhase);

    // Signals leave the cell body and run outward along the real branches.
    float a1 = fract(uTime * 0.105 + uPhase - aDist);
    float a2 = fract(uTime * 0.105 + uPhase + 0.43 - aDist);
    float pulse = exp(-a1 * 22.0) + 0.55 * exp(-a2 * 30.0);
    float f = uFire - aDist;                       // extra wave on click
    pulse += step(0.0, f) * exp(-f * 16.0) * 1.3;
    float w = uHit - aHit;                         // wave from a clicked spot, both ways along the branches
    pulse += step(0.0, w) * exp(-w * 13.0) * 1.9;
    pulse *= grown;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec4 clip = projectionMatrix * mv;
    vec2 ndc = clip.xy / max(clip.w, 0.001);
    float m = length((ndc - uMouse) * vec2(uAspect, 1.0));
    float near = uMouseOn * exp(-m * m * 22.0) * grown;
    gl_Position = clip;

    float depth = max(-mv.z, 0.05);
    float size = uSize * uPx * (0.75 + 0.6 * rnd.y) * (1.0 + pulse * 0.9 + near * 0.6);
    gl_PointSize = clamp(size * 6.3 / depth, 1.0, 34.0 * uPx);

    vec3 gold = vec3(1.0, 0.70, 0.34), white = vec3(1.0, 0.93, 0.82);
    vec3 c = mix(uTint, gold, clamp(pulse * 1.3 + near * 0.75, 0.0, 1.0));
    c = mix(c, white, clamp(pulse - 0.55, 0.0, 1.0));
    vC = c;
    // Fade what is about to hit the lens, so the fly-through stays soft.
    float lens = smoothstep(0.12, 0.9, depth);
    vA = uFade * uGain * lens * mix(0.35, 1.0, grown) * smoothstep(0.0, 0.12, uReveal)
       * (0.40 + 0.26 * rnd.z + pulse * 0.95 + near * 0.55);
  }`;

const somaVert = /* glsl */ `
  uniform float uTime, uPhase, uPx, uFade, uReveal, uFire; varying float vA; varying vec3 vC;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float a = fract(uTime * 0.105 + uPhase), b = fract(uTime * 0.105 + uPhase + 0.43);
    float k = exp(-a * 14.0) + 0.55 * exp(-b * 18.0) + step(0.0, uFire) * exp(-uFire * 9.0);
    gl_PointSize = clamp(uPx * (58.0 + 46.0 * k) * 6.3 / max(-mv.z, 0.4), 1.0, 220.0);
    vA = uFade * smoothstep(0.0, 0.15, uReveal) * (0.12 + 0.42 * k); vC = vec3(1.0, 0.72, 0.40);
  }`;
const glowFrag = /* glsl */ `
  varying float vA; varying vec3 vC;
  void main(){
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = vA * (exp(-d * d * 5.0) - 0.0067);
    if (a < 0.002) discard;
    gl_FragColor = vec4(vC * a, a);
  }`;

interface Dust { count: number; per: number; somas: { pos: number[]; len: number }[]; clouds: ArrayBuffer[] }

function parseDust(buf: ArrayBuffer): Dust {
  const dv = new DataView(buf);
  if (buf.byteLength < 16 || dv.getUint32(0, true) !== 0x3155444e) throw new Error('bad neuron dust file');
  const count = dv.getUint32(4, true), per = dv.getUint32(8, true);
  const somas = Array.from({ length: count }, (_, i) => ({
    pos: [0, 4, 8].map((k) => dv.getFloat32(16 + i * 16 + k, true)),
    len: dv.getFloat32(16 + i * 16 + 12, true),
  }));
  const base = 16 + count * 16;
  const clouds = somas.map((_, i) => buf.slice(base + i * per * 8, base + (i + 1) * per * 8));
  return { count, per, somas, clouds };
}

// Distances along the branches from any point of a neuron. Points are binned by
// place AND by distance from the cell body, so two branches that merely pass
// close to each other are not joined.
const CELL = 0.012, BIN = 0.012;
function branchGraph(cloud: ArrayBuffer, per: number) {
  const pos = new Int16Array(cloud), dist = new Uint16Array(cloud);
  const ids = new Map<number, number>(), at: number[][] = [], node = new Uint16Array(per);
  const key = (x: number, y: number, z: number, d: number) => ((x * 256 + y) * 256 + z) * 128 + d;
  for (let i = 0; i < per; i++) {
    const c = [0, 1, 2].map((k) => Math.floor(pos[i * 4 + k] / 32767 / CELL) + 128);
    const k = key(c[0], c[1], c[2], Math.floor(dist[i * 4 + 3] / 65535 / BIN));
    let n = ids.get(k);
    if (n === undefined) { n = at.length; ids.set(k, n); at.push([...c, Math.floor(dist[i * 4 + 3] / 65535 / BIN), pos[i * 4] / 32767, pos[i * 4 + 1] / 32767, pos[i * 4 + 2] / 32767]); }
    node[i] = n;
  }
  const links = at.map(([x, y, z, d], n) => {
    const out: number[] = [];
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (let e = -1; e < 2; e++) {
      const m = ids.get(key(x + a, y + b, z + c, d + e));
      if (m !== undefined && m !== n) out.push(m, Math.hypot(at[m][4] - at[n][4], at[m][5] - at[n][5], at[m][6] - at[n][6]));
    }
    return out;
  });
  // Label-correcting search: a few thousand nodes, well under a frame.
  return (start: number, len: number, out: Float32Array) => {
    const d = new Float32Array(at.length).fill(Infinity), waiting = new Uint8Array(at.length);
    let queue = [node[start]]; d[node[start]] = 0;
    while (queue.length) {
      const next: number[] = [];
      for (const n of queue) {
        waiting[n] = 0;
        const l = links[n];
        for (let k = 0; k < l.length; k += 2) if (d[n] + l[k + 1] < d[l[k]] - 1e-6) { d[l[k]] = d[n] + l[k + 1]; if (!waiting[l[k]]) { waiting[l[k]] = 1; next.push(l[k]); } }
      }
      queue = next;
    }
    for (let i = 0; i < per; i++) out[i] = Number.isFinite(d[node[i]]) ? d[node[i]] / len : 99;
  };
}

export interface UniverseOptions { lite: boolean; still: boolean; copy?: HTMLElement | null }
export interface Universe {
  /** 0 at the top of the page, 1 once the hero has been scrolled through */
  setProgress(p: number): void;
  setRunning(run: boolean): void;
  dispose(): void;
}

export async function createUniverse(canvas: HTMLCanvasElement, opts: UniverseOptions): Promise<Universe> {
  const res = await fetch(opts.lite ? '/neurons/dust-lite.bin' : '/neurons/dust.bin');
  if (!res.ok) throw new Error(`neuron dust: ${res.status}`);
  const dust = parseDust(await res.arrayBuffer());

  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.setClearColor(new Color(0x000000), 1);

  const garbage: { dispose(): void }[] = [renderer];
  const keep = <T extends { dispose(): void }>(x: T): T => { garbage.push(x); return x; };

  // Uniform objects shared by every layer.
  const u = {
    uTime: { value: 0 }, uPx: { value: 1 }, uFade: { value: 1 }, uReveal: { value: 0 },
    uAspect: { value: 1 }, uMouse: { value: new Vector2(9, 9) }, uMouseOn: { value: 0 },
  };

  // --- backdrop ---------------------------------------------------------
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = keep(new PlaneGeometry(2, 2));
  const target = keep(new WebGLRenderTarget(160, 100, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }));
  const nebulaMat = keep(new ShaderMaterial({
    vertexShader: quadVert, fragmentShader: nebulaFrag, depthTest: false, depthWrite: false, blending: NoBlending,
    uniforms: { uTime: u.uTime, uAspect: u.uAspect, uDive: { value: 0 }, uLook: { value: new Vector2() }, uRing: { value: new Vector2(0.5, 0.66) } },
  }));
  const nebula = new Scene(); nebula.add(new Mesh(quad, nebulaMat));
  const backMat = keep(new ShaderMaterial({
    vertexShader: quadVert, fragmentShader: backFrag, depthTest: false, depthWrite: false, blending: NoBlending,
    uniforms: { uMap: { value: target.texture }, uFade: u.uFade },
  }));
  const back = new Scene(); back.add(new Mesh(quad, backMat));

  // --- world ------------------------------------------------------------
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.05, 90);
  const additive = { transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true } as const;

  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const starCount = opts.lite ? 900 : 2200;
  const starPos = new Float32Array(starCount * 3), starSeed = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    starPos[i * 3] = (random() - 0.5) * 60; starPos[i * 3 + 1] = (random() - 0.5) * 44; starPos[i * 3 + 2] = -10 - random() * 32;
    for (let k = 0; k < 3; k++) starSeed[i * 3 + k] = random();
  }
  const starGeo = keep(new BufferGeometry());
  starGeo.setAttribute('position', new BufferAttribute(starPos, 3));
  starGeo.setAttribute('aSeed', new BufferAttribute(starSeed, 3));
  const stars = new Points(starGeo, keep(new ShaderMaterial({ vertexShader: starVert, fragmentShader: dotFrag, uniforms: { uTime: u.uTime, uPx: u.uPx, uFade: u.uFade }, ...additive })));
  stars.frustumCulled = false;
  scene.add(stars);

  // Filled when a neuron is clicked: distance of every point from that spot.
  const hits = dust.clouds.map(() => new BufferAttribute(new Float32Array(dust.per), 1));
  const cloudGeo = (i: number, points: number) => {
    const g = keep(new BufferGeometry());
    const pos = new InterleavedBuffer(new Int16Array(dust.clouds[i]), 4);
    const dist = new InterleavedBuffer(new Uint16Array(dust.clouds[i]), 4);
    g.setAttribute('position', new InterleavedBufferAttribute(pos, 3, 0, true));
    g.setAttribute('aDist', new InterleavedBufferAttribute(dist, 1, 3, true));
    g.setAttribute('aHit', hits[i]);
    g.setDrawRange(0, Math.min(points, dust.per));
    return g;
  };
  const never = { uFire: { value: -1 }, uHit: { value: -1 } };
  const signals = dust.clouds.map(() => ({ uFire: { value: -1 }, uHit: { value: -1 } }));
  const cloudMat = (tint: number[], phase: number, gain: number, size: number, signal = never) => keep(new ShaderMaterial({
    vertexShader: neuronVert, fragmentShader: dotFrag, ...additive,
    uniforms: { ...u, ...signal, uTint: { value: new Vector3(...tint) }, uPhase: { value: phase }, uGain: { value: gain }, uSize: { value: size } },
  }));
  // Mesh space is y-down; half a turn about x puts it upright without mirroring it.
  const upright = (o: Points) => { o.scale.set(SCALE, -SCALE, -SCALE); o.position.set(-RING[0] * SCALE, RING[1] * SCALE, RING[2] * SCALE); o.frustumCulled = false; return o; };

  const heart = new Group(); scene.add(heart);
  const tints = [[0.50, 0.64, 1.0], [0.78, 0.70, 1.0], [0.62, 0.84, 0.98]];
  const phases = [0.0, 0.36, 0.7];
  const heroGeos: BufferGeometry[] = [];
  const haloGeos = Array.from({ length: dust.count }, (_, i) => cloudGeo(i, 2200));
  for (let i = 0; i < dust.count; i++) {
    const g = cloudGeo(i, dust.per); heroGeos.push(g);
    heart.add(upright(new Points(g, cloudMat(tints[i % 3], phases[i % 3], opts.lite ? 0.95 : 0.62, opts.lite ? 1.9 : 1.75, signals[i]))));
    // Sparse, wide and very faint: reads as glow around the branches.
    heart.add(upright(new Points(haloGeos[i], cloudMat(tints[i % 3], phases[i % 3], 0.075, 15, signals[i]))));
    const sg = keep(new BufferGeometry());
    sg.setAttribute('position', new BufferAttribute(new Float32Array(dust.somas[i].pos), 3));
    heart.add(upright(new Points(sg, keep(new ShaderMaterial({ vertexShader: somaVert, fragmentShader: glowFrag, uniforms: { ...u, uFire: signals[i].uFire, uPhase: { value: phases[i % 3] } }, ...additive })))));
  }

  // A short flare where the visitor touched the neuron.
  const flareGeo = keep(new BufferGeometry());
  const flareAt = new BufferAttribute(new Float32Array(3), 3);
  flareGeo.setAttribute('position', flareAt);
  const flareFade = { value: 0 };
  const flare = upright(new Points(flareGeo, keep(new ShaderMaterial({ vertexShader: somaVert, fragmentShader: glowFrag, uniforms: { ...u, uFade: flareFade, uFire: { value: 0 }, uPhase: { value: 0.5 } }, ...additive }))));
  flare.visible = false;
  heart.add(flare);

  // The same neurons far away, like galaxies. They reuse a sparse prefix.
  const farGeos = Array.from({ length: dust.count }, (_, i) => cloudGeo(i, 2600));
  const farCount = opts.lite ? 6 : 12;
  const far: Group[] = [];
  for (let i = 0; i < farCount; i++) {
    const g = new Group();
    // The first few wait just past the ring, for the end of the fly-through.
    const z = i < 4 ? -6.5 - i * 1.6 : -10 - random() * 14, side = i % 2 ? 1 : -1;
    g.position.set(side * (0.9 + random() * 2.2) * (-z / 6), (random() - 0.5) * 2.6 * (-z / 6), z);
    g.rotation.set(random() * 6.28, random() * 6.28, random() * 6.28);
    g.add(upright(new Points(farGeos[i % dust.count], cloudMat([0.42, 0.52, 0.86], random(), 0.6, 2.0))));
    far.push(g); scene.add(g);
  }

  // What waits on the other side: another whole neuron, lit up during the dive.
  const beyond = new Group();
  const beyondMats = [cloudMat([0.62, 0.72, 1.0], 0.2, 0, 2.1), cloudMat([0.62, 0.72, 1.0], 0.2, 0, 14)];
  beyond.position.set(0, 0, -8.5);
  beyond.add(upright(new Points(heroGeos[1], beyondMats[0])), upright(new Points(haloGeos[1], beyondMats[1])));
  scene.add(beyond);

  // --- framing ----------------------------------------------------------
  let width = 0, height = 0, dist = 6, lift = 0, quality = Math.min(window.devicePixelRatio || 1, opts.lite ? 1.75 : 1.5);
  const minQuality = Math.min(quality, 0.8), topQuality = quality;
  let climbs = 0;
  const resize = () => {
    width = canvas.clientWidth || 1; height = canvas.clientHeight || 1;
    renderer.setPixelRatio(quality); renderer.setSize(width, height, false);
    const aspect = width / height;
    // Portrait frames the ring; landscape opens up until both wings fit.
    const wantW = Math.max(2.7 + Math.max(0, aspect - 0.46) * 3.4, 3.9 * aspect);
    // The ring sits in the space between the nav and the headline, whatever the
    // screen or language, and shrinks if that space is short.
    const nav = Math.min(76, height * 0.1);
    const free = Math.max(120, (opts.copy ? height - opts.copy.offsetHeight : height * 0.6) - nav);
    const visH = Math.max(wantW / aspect, (1.75 * height) / free);
    dist = visH / 2 / Math.tan((FOV * Math.PI) / 360);
    const ringUp = 1 - (2 * (nav + free * 0.47)) / height; // ring centre, in NDC
    lift = -ringUp * visH / 2;
    camera.aspect = aspect; camera.updateProjectionMatrix();
    u.uAspect.value = aspect; u.uPx.value = quality;
  };

  // --- input ------------------------------------------------------------
  const mouse = new Vector2(), look = new Vector2(), light = new Vector2(9, 9);
  let mouseSeen = false, flareSince = -1e9;
  const firedAt = dust.clouds.map(() => -1e9), hitAt = dust.clouds.map(() => -1e9);
  const graphs: (ReturnType<typeof branchGraph> | undefined)[] = [];
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const r = canvas.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    if (!mouseSeen) light.copy(mouse);
    mouseSeen = true;
  };
  const onLeave = () => { mouseSeen = false; };

  // --- loop -------------------------------------------------------------
  let progress = 0, eased = 0, clock = 0, last = 0, raf = 0, running = false, dead = false, slow = 0, frames = 0, drawn = 0;
  const spot = new Vector3();
  const onTap = (e: MouseEvent) => {
    // Past the ring there is nothing close enough to touch: every cell fires.
    if (eased > 0.45) { firedAt.fill(clock); return; }
    const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = Infinity, who = 0, point = 0;
    scene.updateMatrixWorld();
    for (let i = 0; i < dust.count; i++) {
      const m = heart.children[i * 3].matrixWorld, p = new Int16Array(dust.clouds[i]);
      for (let k = 0; k < dust.per; k += 3) {
        spot.set(p[k * 4] / 32767, p[k * 4 + 1] / 32767, p[k * 4 + 2] / 32767).applyMatrix4(m).project(camera);
        const d = ((spot.x + 1) / 2 * r.width - mx) ** 2 + ((1 - spot.y) / 2 * r.height - my) ** 2;
        if (d < best) { best = d; who = i; point = k; }
      }
    }
    (graphs[who] ??= branchGraph(dust.clouds[who], dust.per))(point, dust.somas[who].len, hits[who].array as Float32Array);
    hits[who].needsUpdate = true;
    hitAt[who] = clock;
    // The neighbours answer from their own cell bodies a moment later.
    firedAt.forEach((_, i) => { if (i !== who) firedAt[i] = clock + 0.9 + 0.5 * ((i - who + dust.count) % dust.count - 1); });
    const p = new Int16Array(dust.clouds[who]);
    flareAt.setXYZ(0, p[point * 4] / 32767, p[point * 4 + 1] / 32767, p[point * 4 + 2] / 32767);
    flareAt.needsUpdate = true; flareSince = clock;
  };
  const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  const render = (dt: number) => {
    eased += (progress - eased) * (opts.still ? 1 : 1 - Math.exp(-dt * 7));
    look.lerp(mouseSeen ? mouse : new Vector2(), 1 - Math.exp(-dt * 2.2));
    light.lerp(mouse, 1 - Math.exp(-dt * 9));
    u.uMouse.value.copy(light);
    u.uMouseOn.value += ((mouseSeen ? 1 : 0) - u.uMouseOn.value) * (1 - Math.exp(-dt * 4));
    u.uTime.value = clock;
    signals.forEach((s, i) => { s.uFire.value = (clock - firedAt[i]) * 0.42; s.uHit.value = (clock - hitAt[i]) * 0.42; });
    flareFade.value = 1.6 * Math.exp(-(clock - flareSince) * 2.6);
    flare.visible = clock - flareSince < 2.5;
    u.uReveal.value = opts.still ? 1 : 1 - Math.pow(1 - Math.min(1, clock / 5.5), 2);
    u.uFade.value = 1 - 0.35 * smooth(0.8, 1, eased);

    // Through the ring: centre on it first, then accelerate past.
    const go = eased * eased * (1.6 - 0.6 * eased), centre = smooth(0, 0.45, eased);
    const calm = 1 - centre;
    heart.rotation.y = calm * (Math.sin(clock * 0.11) * 0.16 + look.x * 0.13);
    heart.rotation.x = calm * (Math.sin(clock * 0.083) * 0.04 - look.y * 0.06);
    heart.rotation.z = eased * 0.35;
    camera.position.set(look.x * 0.1 * calm, lift * calm, dist - go * (dist + 1.2));
    far.forEach((g, i) => { g.rotation.y += dt * 0.012 * (i % 2 ? 1 : -1); });

    const arrive = smooth(0.35, 0.9, eased);
    beyond.visible = arrive > 0;
    beyond.rotation.set(0, Math.sin(clock * 0.1) * 0.12, -0.25 + eased * 0.25);
    beyondMats[0].uniforms.uGain.value = arrive * (opts.lite ? 1.3 : 0.95);
    beyondMats[1].uniforms.uGain.value = arrive * 0.1;

    nebulaMat.uniforms.uDive.value = eased;
    nebulaMat.uniforms.uLook.value.copy(look);
    nebulaMat.uniforms.uRing.value.set(0.5, 0.5 + (-lift / (dist * Math.tan((FOV * Math.PI) / 360))) * 0.5 * calm);
    // The nebula drifts slowly, so it only needs refreshing every few frames
    // (every frame it was half of the total GPU cost on integrated graphics).
    if (opts.still || drawn++ % 4 === 0 || dt === 0) { renderer.setRenderTarget(target); renderer.render(nebula, flat); renderer.setRenderTarget(null); }
    renderer.render(back, flat); renderer.render(scene, camera);
  };

  const tick = (now: number) => {
    raf = 0;
    if (!running || dead) return;
    const raw = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    const dt = Math.min(raw, 0.05);
    clock += dt;
    render(dt);
    // Step the resolution down on machines that cannot hold the frame rate.
    if (raw < 0.25 && ++frames > 30) {
      slow = slow * 0.95 + raw * 0.05;
      if (slow > 0.0215 && frames > 90) {
        if (quality > minQuality) { quality = Math.max(minQuality, quality - 0.25); resize(); render(0); }
        else heroGeos.forEach((g) => g.setDrawRange(0, Math.max(9000, Math.round(g.drawRange.count * 0.75))));
        frames = 0; slow = 0.016;
      } else if (slow < 0.0175 && frames > 240 && quality < topQuality && climbs < 3) {
        // The slow moment has passed: sharpen again, a few times at most.
        quality = Math.min(topQuality, quality + 0.25); climbs++; resize(); render(0);
        frames = 0; slow = 0.016;
      }
    } else if (frames <= 30) slow = 0.016;
    raf = requestAnimationFrame(tick);
  };

  const ro = new ResizeObserver(() => { resize(); if (opts.still || !running) render(0); });
  const host = canvas.parentElement ?? canvas;
  if (opts.still) clock = 9.3; // a composed frame: fully grown, signals mid-branch
  resize();
  render(0);
  ro.observe(canvas);
  if (opts.copy) ro.observe(opts.copy);
  if (!opts.still) {
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    host.addEventListener('click', onTap);
  }
  return {
    setProgress(p) { progress = Math.min(1, Math.max(0, p)); },
    setRunning(run) {
      if (opts.still || run === running) return;
      running = run; last = 0;
      if (run && !raf) raf = requestAnimationFrame(tick);
    },
    dispose() {
      dead = true; running = false;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      host.removeEventListener('click', onTap);
      garbage.forEach((g) => g.dispose());
    },
  };
}
