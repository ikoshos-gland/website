import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../i18n/LanguageContext';
import './gaussian-process.css';

// Seven figures that build a Gaussian process from a single uncertain number:
// GPBell (one Gaussian) -> GPPair (two, correlated) -> GPSlice (conditioning) ->
// GPLines (same sample, drawn over time) -> GPMany (many points, distance rule) ->
// GPKernel (length scale) -> GPRegression (conditioning on measurements).
// Running example everywhere: tomorrow's temperature, prior 20 +- 3 degrees C.
// All drawing is plain canvas 2D. No chart library.

type Lang = 'en' | 'tr' | 'de';
type Ctx = CanvasRenderingContext2D;

const EN = {
  play: 'Animate',
  pause: 'Pause',
  predict: { tag: 'Predict first', show: 'Show answer', hide: 'Hide answer' },
  bell: {
    aria: 'A bell curve whose mean and width follow the sliders, with samples drawn from it.',
    mu: 'Mean μ',
    sigma: 'Uncertainty σ',
    draw1: 'Draw 1 sample',
    draw20: 'Draw 20',
    clear: 'Clear',
    none: 'No samples yet',
    info: (n: number, p: number) => `${n} samples, ${p}% inside μ ± σ`,
    capTitle: 'One uncertain number.',
    cap: 'The teal curve is the belief about tomorrow’s noon temperature. Each gold dot is one tomorrow that could actually happen. Shrink σ and the dots crowd the peak.',
  },
  pair: {
    aria: 'Scatter of temperature at 12:00 against temperature at 13:00 for a chosen correlation.',
    rho: 'Correlation ρ',
    resample: 'New samples',
    x: 'temperature at 12:00',
    y: 'temperature at 13:00',
    lgSample: 'one possible tomorrow',
    lgRegion: '1σ and 2σ regions',
    capTitle: 'Two numbers and the bond between them.',
    cap: 'At ρ = 0 the cloud is round, so knowing 12:00 says nothing about 13:00. Push ρ toward 1 and the cloud collapses onto the diagonal.',
  },
  slice: {
    aria: 'Left, the point cloud with a measurement line. Right, the belief about 13:00 before and after the measurement.',
    rho: 'Correlation ρ',
    obs: 'Measured at 12:00',
    before: 'Belief about 13:00, before',
    after: 'Belief about 13:00, after',
    x: '12:00',
    y: '13:00',
    panel: 'belief about 13:00',
    capTitle: 'Conditioning is slicing the cloud.',
    cap: 'Gold dots are the scenarios that survive the measurement. Their vertical spread is the new belief (solid teal). The dashed grey curve is the belief from before.',
  },
  lines: {
    ariaL: 'Each sample as one point, 12:00 against 13:00.',
    ariaR: 'The same samples drawn as lines over the time axis.',
    rho: 'Correlation ρ',
    one: 'New sample',
    ten: 'Draw 10',
    clear: 'Clear',
    left: 'x: 12:00   y: 13:00',
    right: 'x: time   y: temperature',
    capTitle: 'Same numbers, a different picture.',
    cap: 'Every dot on the left is a line on the right. The newest sample is gold in both panels. High ρ gives flat lines, negative ρ gives crossing ones.',
  },
  many: {
    aria: 'Samples of the day’s temperature shown at a chosen number of time points.',
    apart: (h: number) => `${h} h apart`,
    points: 'Number of points',
    one: 'New sample',
    clear: 'Clear',
    note: 'Moving the slider keeps the sample and only changes how many of its points you look at.',
    capTitle: 'From two numbers to many, with one rule.',
    cap: 'All points come from one big Gaussian. The rule above sets every pairwise ρ from the time gap alone. At 61 points the list of numbers has become a curve.',
  },
  kernel: {
    ariaL: 'Correlation as a function of the time gap for the chosen length scale.',
    ariaR: 'Three sample curves drawn from the kernel.',
    ell: 'Length scale ℓ',
    gap: 'time gap (hours)',
    smp: 'three samples from this kernel',
    read: (r: string) => `1 h apart: ρ = ${r}`,
    resample: 'New samples',
    capTitle: 'The rule is called a kernel, and it has a knob.',
    cap: 'ℓ sets how far the bond reaches. Tiny ℓ gives noise, large ℓ gives slow, almost straight curves. It changes how fast the curves can bend, not how high they go.',
  },
  reg: {
    aria: 'Gaussian process regression of temperature between 08:00 and 20:00, conditioned on the measurements.',
    ell: 'Length scale ℓ',
    time: 'Measurement time',
    temp: 'Measured temperature',
    add: 'Add measurement',
    undo: 'Remove last',
    clearAll: 'Remove all',
    resample: 'New paths',
    lgMean: 'mean',
    lgBand: 'mean ± 2σ',
    lgPaths: 'possible days',
    lgObs: 'measurement',
    lgGhost: 'will be added here',
    count: (n: number) => (n === 0 ? 'No measurements' : n === 1 ? '1 measurement' : `${n} measurements`),
    hint: 'You can also click the plot. Click a measurement to remove it.',
    capTitle: 'Gaussian process regression.',
    cap: 'The band pinches to zero on every measurement and swells in the gaps. Every dashed path has to pass through the measurements and is free everywhere else.',
  },
};

type Dict = typeof EN;

const TR: Dict = {
  play: 'Canlandır',
  pause: 'Duraklat',
  predict: { tag: 'Önce tahmin et', show: 'Cevabı göster', hide: 'Cevabı gizle' },
  bell: {
    aria: 'Ortalaması ve genişliği sürgülere bağlı bir çan eğrisi ve ondan çekilen örnekler.',
    mu: 'Ortalama μ',
    sigma: 'Belirsizlik σ',
    draw1: '1 örnek çek',
    draw20: '20 örnek çek',
    clear: 'Temizle',
    none: 'Henüz örnek yok',
    info: (n: number, p: number) => `${n} örnek, μ ± σ içinde kalan: %${p}`,
    capTitle: 'Emin olmadığın tek bir sayı.',
    cap: 'Turkuaz eğri, yarın öğlen sıcaklığı hakkındaki inanç. Her altın nokta gerçekten yaşanabilecek bir yarın. σ küçülünce noktalar tepeye yığılır.',
  },
  pair: {
    aria: 'Seçilen korelasyon için 12:00 sıcaklığına karşı 13:00 sıcaklığı nokta bulutu.',
    rho: 'Korelasyon ρ',
    resample: 'Yeni örnekler',
    x: '12:00 sıcaklığı',
    y: '13:00 sıcaklığı',
    lgSample: 'bir olası yarın',
    lgRegion: '1σ ve 2σ bölgeleri',
    capTitle: 'İki sayı ve aralarındaki bağ.',
    cap: 'ρ = 0 iken bulut yuvarlaktır, 12:00 bilgisi 13:00 hakkında hiçbir şey söylemez. ρ 1’e yaklaştıkça bulut köşegene çöker.',
  },
  slice: {
    aria: 'Solda ölçüm çizgisiyle nokta bulutu. Sağda 13:00 inancının ölçümden önceki ve sonraki hali.',
    rho: 'Korelasyon ρ',
    obs: '12:00 ölçümü',
    before: 'Ölçümden önce 13:00 inancı',
    after: 'Ölçümden sonra 13:00 inancı',
    x: '12:00',
    y: '13:00',
    panel: '13:00 inancı',
    capTitle: 'Koşullandırma, bulutu dilimlemektir.',
    cap: 'Altın noktalar ölçümle uyumlu kalan senaryolar. Onların dikey dağılımı yeni inançtır (düz turkuaz). Kesikli gri eğri önceki inanç.',
  },
  lines: {
    ariaL: 'Her örnek tek nokta olarak, 12:00’ye karşı 13:00.',
    ariaR: 'Aynı örnekler zaman ekseni üzerinde çizgi olarak.',
    rho: 'Korelasyon ρ',
    one: 'Yeni örnek',
    ten: '10 örnek',
    clear: 'Temizle',
    left: 'x: 12:00   y: 13:00',
    right: 'x: saat   y: sıcaklık',
    capTitle: 'Aynı sayılar, başka bir resim.',
    cap: 'Soldaki her nokta sağda bir çizgidir. En yeni örnek iki panelde de altın renkte. Yüksek ρ yatık çizgiler, negatif ρ kesişen çizgiler verir.',
  },
  many: {
    aria: 'Gün içi sıcaklık örnekleri, seçilen sayıda zaman noktasında gösteriliyor.',
    apart: (h: number) => `${h} saat arayla`,
    points: 'Nokta sayısı',
    one: 'Yeni örnek',
    clear: 'Temizle',
    note: 'Sürgüyü oynatınca örnek aynı kalır, sadece kaç noktasına baktığın değişir.',
    capTitle: 'İki sayıdan çok sayıya, tek bir kuralla.',
    cap: 'Bütün noktalar tek bir büyük Gaussian’dan gelir. Yukarıdaki kural her çiftin ρ değerini sadece saat farkından üretir. 61 noktada sayı listesi bir eğriye dönüşür.',
  },
  kernel: {
    ariaL: 'Seçilen length scale için saat farkına karşı korelasyon.',
    ariaR: 'Bu kernelden çekilmiş üç örnek eğri.',
    ell: 'Length scale ℓ',
    gap: 'saat farkı',
    smp: 'bu kernelden üç örnek',
    read: (r: string) => `1 saat arayla: ρ = ${r}`,
    resample: 'Yeni örnekler',
    capTitle: 'Kuralın adı kernel, ve bir ayar düğmesi var.',
    cap: 'ℓ bağın ne kadar uzağa eriştiğini belirler. Çok küçük ℓ parazit, büyük ℓ ağır ağır salınan neredeyse düz eğriler verir. Eğrilerin yüksekliğini değil, ne kadar hızlı kıvrılabildiğini ayarlar.',
  },
  reg: {
    aria: '08:00 ile 20:00 arasında ölçümlere koşullanmış Gaussian process sıcaklık regresyonu.',
    ell: 'Length scale ℓ',
    time: 'Ölçüm saati',
    temp: 'Ölçülen sıcaklık',
    add: 'Ölçüm ekle',
    undo: 'Son ölçümü sil',
    clearAll: 'Hepsini sil',
    resample: 'Yeni seyirler',
    lgMean: 'ortalama',
    lgBand: 'ortalama ± 2σ',
    lgPaths: 'olası seyirler',
    lgObs: 'ölçüm',
    lgGhost: 'eklenecek yer',
    count: (n: number) => (n === 0 ? 'Ölçüm yok' : `${n} ölçüm`),
    hint: 'Grafiğe tıklayarak da ekleyebilirsin. Bir ölçüme tıklarsan silinir.',
    capTitle: 'Gaussian process regresyonu.',
    cap: 'Bant her ölçümün üzerinde sıfıra büzülür, aralarda şişer. Kesikli seyirlerin hepsi ölçümlerden geçmek zorundadır, geri kalan her yerde serbesttir.',
  },
};

const DE: Dict = {
  play: 'Animieren',
  pause: 'Pause',
  predict: { tag: 'Erst schätzen', show: 'Antwort zeigen', hide: 'Antwort verbergen' },
  bell: {
    aria: 'Eine Glockenkurve, deren Mittelwert und Breite den Reglern folgen, mit daraus gezogenen Stichproben.',
    mu: 'Mittelwert μ',
    sigma: 'Unsicherheit σ',
    draw1: '1 Stichprobe',
    draw20: '20 ziehen',
    clear: 'Leeren',
    none: 'Noch keine Stichproben',
    info: (n: number, p: number) => `${n} Stichproben, ${p} % innerhalb μ ± σ`,
    capTitle: 'Eine unsichere Zahl.',
    cap: 'Die türkise Kurve ist die Überzeugung über die morgige Mittagstemperatur. Jeder goldene Punkt ist ein Morgen, der tatsächlich eintreten könnte. Bei kleinem σ drängen sich die Punkte am Gipfel.',
  },
  pair: {
    aria: 'Punktwolke der Temperatur um 12:00 gegen die Temperatur um 13:00 für die gewählte Korrelation.',
    rho: 'Korrelation ρ',
    resample: 'Neue Stichproben',
    x: 'Temperatur um 12:00',
    y: 'Temperatur um 13:00',
    lgSample: 'ein mögliches Morgen',
    lgRegion: '1σ- und 2σ-Bereich',
    capTitle: 'Zwei Zahlen und ihre Bindung.',
    cap: 'Bei ρ = 0 ist die Wolke rund, 12:00 verrät nichts über 13:00. Geht ρ gegen 1, fällt die Wolke auf die Diagonale zusammen.',
  },
  slice: {
    aria: 'Links die Punktwolke mit Messlinie. Rechts die Überzeugung über 13:00 vor und nach der Messung.',
    rho: 'Korrelation ρ',
    obs: 'Messung um 12:00',
    before: 'Überzeugung über 13:00, vorher',
    after: 'Überzeugung über 13:00, nachher',
    x: '12:00',
    y: '13:00',
    panel: 'Überzeugung über 13:00',
    capTitle: 'Konditionieren heißt, die Wolke zu schneiden.',
    cap: 'Goldene Punkte sind die Szenarien, die die Messung überleben. Ihre vertikale Streuung ist die neue Überzeugung (türkis). Die gestrichelte graue Kurve ist die vorherige.',
  },
  lines: {
    ariaL: 'Jede Stichprobe als ein Punkt, 12:00 gegen 13:00.',
    ariaR: 'Dieselben Stichproben als Linien über der Zeitachse.',
    rho: 'Korrelation ρ',
    one: 'Neue Stichprobe',
    ten: '10 ziehen',
    clear: 'Leeren',
    left: 'x: 12:00   y: 13:00',
    right: 'x: Uhrzeit   y: Temperatur',
    capTitle: 'Dieselben Zahlen, ein anderes Bild.',
    cap: 'Jeder Punkt links ist rechts eine Linie. Die neueste Stichprobe ist in beiden Feldern golden. Hohes ρ ergibt flache Linien, negatives ρ sich kreuzende.',
  },
  many: {
    aria: 'Stichproben des Tagesverlaufs, gezeigt an einer wählbaren Zahl von Zeitpunkten.',
    apart: (h: number) => `${h} h Abstand`,
    points: 'Anzahl der Punkte',
    one: 'Neue Stichprobe',
    clear: 'Leeren',
    note: 'Der Regler behält die Stichprobe bei und ändert nur, wie viele ihrer Punkte sichtbar sind.',
    capTitle: 'Von zwei Zahlen zu vielen, mit einer Regel.',
    cap: 'Alle Punkte stammen aus einer einzigen großen Gauß-Verteilung. Die Regel oben bestimmt jedes paarweise ρ allein aus dem Zeitabstand. Bei 61 Punkten ist aus der Zahlenliste eine Kurve geworden.',
  },
  kernel: {
    ariaL: 'Korrelation als Funktion des Zeitabstands für die gewählte Längenskala.',
    ariaR: 'Drei aus dem Kernel gezogene Kurven.',
    ell: 'Längenskala ℓ',
    gap: 'Zeitabstand (Stunden)',
    smp: 'drei Stichproben aus diesem Kernel',
    read: (r: string) => `1 h Abstand: ρ = ${r}`,
    resample: 'Neue Stichproben',
    capTitle: 'Die Regel heißt Kernel und hat einen Drehknopf.',
    cap: 'ℓ legt fest, wie weit die Bindung reicht. Winziges ℓ ergibt Rauschen, großes ℓ langsame, fast gerade Kurven. Es ändert, wie schnell sich die Kurven biegen können, nicht wie hoch sie gehen.',
  },
  reg: {
    aria: 'Gauß-Prozess-Regression der Temperatur zwischen 08:00 und 20:00, konditioniert auf die Messungen.',
    ell: 'Längenskala ℓ',
    time: 'Messzeit',
    temp: 'Gemessene Temperatur',
    add: 'Messung hinzufügen',
    undo: 'Letzte entfernen',
    clearAll: 'Alle entfernen',
    resample: 'Neue Verläufe',
    lgMean: 'Mittelwert',
    lgBand: 'Mittelwert ± 2σ',
    lgPaths: 'mögliche Tage',
    lgObs: 'Messung',
    lgGhost: 'wird hier eingefügt',
    count: (n: number) => (n === 0 ? 'Keine Messungen' : n === 1 ? '1 Messung' : `${n} Messungen`),
    hint: 'Ein Klick in die Grafik fügt ebenfalls hinzu. Ein Klick auf eine Messung entfernt sie.',
    capTitle: 'Gauß-Prozess-Regression.',
    cap: 'Das Band schnürt sich an jeder Messung auf null zusammen und schwillt in den Lücken an. Jeder gestrichelte Verlauf muss durch die Messungen gehen und ist überall sonst frei.',
  },
};

const STR: Record<Lang, Dict> = { en: EN, tr: TR, de: DE };

function useT(): { t: Dict; lang: Lang } {
  const lang = (useLang().lang || 'en') as Lang;
  return { t: STR[lang] || EN, lang };
}

// Decimal point in every language, so the readouts match the formulas and the
// code block in the post (KaTeX and NumPy both write 0.9, never 0,9).
const num = (v: number, digits: number, _lang: Lang) => v.toFixed(digits);
const hhmm = (t: number) => {
  const h = Math.floor(t + 1e-9), m = Math.round((t - h) * 60);
  return `${h < 10 ? '0' : ''}${h}:${m < 10 ? '0' : ''}${m}`;
};

const C = {
  teal: '#7FD4CC', gold: '#FFC94A', lime: '#D6FF4F', violet: '#B9A7FF',
  ink: '#ECEDEE', text: '#B7B9BF', muted: '#7C7E85', grid: '#23252B', axis: '#3A3D45', surface: '#15171B',
};
const FONT = '11px "Space Mono", ui-monospace, monospace';
const MU = 20, SG = 3, LO = 10, HI = 30;

// ---------- math ----------
function randn() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const randnVec = (n: number) => Array.from({ length: n }, randn);
const pdf = (x: number, m: number, s: number) => Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI));
const rbf = (a: number, b: number, ell: number) => Math.exp(-((a - b) ** 2) / (2 * ell * ell));

// Lower-triangular Cholesky factor. The floor under the square root keeps a
// nearly singular kernel matrix (large length scale) from producing NaNs.
function chol(K: Float64Array[], n: number) {
  const L: Float64Array[] = [];
  for (let a = 0; a < n; a++) {
    L.push(new Float64Array(n));
    for (let b = 0; b <= a; b++) {
      let s = K[a][b];
      for (let k = 0; k < b; k++) s -= L[a][k] * L[b][k];
      if (a === b) L[a][a] = Math.sqrt(Math.max(s, 1e-12));
      else L[a][b] = s / L[b][b];
    }
  }
  return L;
}
function forwardSolve(L: Float64Array[], rhs: Float64Array, n: number) {
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = rhs[i];
    for (let k = 0; k < i; k++) s -= L[i][k] * x[k];
    x[i] = s / L[i][i];
  }
  return x;
}
function priorChol(ts: number[], ell: number) {
  const n = ts.length, K: Float64Array[] = [];
  for (let i = 0; i < n; i++) {
    K.push(new Float64Array(n));
    for (let j = 0; j < n; j++) K[i][j] = rbf(ts[i], ts[j], ell) + (i === j ? 1e-4 : 0);
  }
  return chol(K, n);
}
const linspace = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

// A pair (z1, z2) of independent standard normal vectors. z1 cos(th) + z2 sin(th)
// is standard normal for every th, so sweeping th makes a sample curve drift
// smoothly while staying an exact draw from the same distribution at every frame.
type ZPair = { a: number[]; b: number[] };
const zPair = (n: number): ZPair => ({ a: randnVec(n), b: randnVec(n) });
function pathFrom(L: Float64Array[], z: ZPair, th: number, n: number) {
  const c = Math.cos(th), s = Math.sin(th), f = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    const row = L[i];
    for (let j = 0; j <= i; j++) sum += row[j] * (z.a[j] * c + z.b[j] * s);
    f[i] = sum;
  }
  return f;
}

// ---------- hooks ----------
const prefersReduced = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function useCanvas(draw: (ctx: Ctx, w: number, h: number) => void) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const redraw = useCallback(() => {
    const cv = ref.current;
    if (!cv) return;
    const r = cv.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(r.width * d), H = Math.round(r.height * d);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    ctx.font = FONT;
    drawRef.current(ctx, r.width, r.height);
  }, []);
  useEffect(() => { redraw(); });
  useEffect(() => {
    const cv = ref.current;
    if (!cv || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => redraw());
    ro.observe(cv);
    const fonts = (document as any).fonts;
    if (fonts && fonts.ready) fonts.ready.then(() => redraw());
    return () => ro.disconnect();
  }, [redraw]);
  return { ref, redraw };
}

// requestAnimationFrame loop that idles while the figure is off screen or the tab is hidden.
function useTicker(target: React.RefObject<HTMLElement | null>, active: boolean, tick: (dt: number) => void) {
  const tickRef = useRef(tick);
  tickRef.current = tick;
  useEffect(() => {
    if (!active) return;
    let raf = 0, last = 0, visible = true;
    const el = target.current;
    const io = el && typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((es) => { visible = es[0].isIntersecting; })
      : null;
    if (io && el) io.observe(el);
    const loop = (now: number) => {
      const dt = last ? Math.min(now - last, 64) : 16;
      last = now;
      if (visible && !document.hidden) tickRef.current(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); if (io) io.disconnect(); };
  }, [active, target]);
}

// ---------- shared drawing ----------
function tempGrid(ctx: Ctx, x0: number, x1: number, py: (v: number) => number, labelX: number) {
  ctx.lineWidth = 1;
  for (let v = LO; v <= HI; v += 5) {
    ctx.strokeStyle = C.grid;
    ctx.beginPath(); ctx.moveTo(x0, py(v)); ctx.lineTo(x1, py(v)); ctx.stroke();
    ctx.fillStyle = C.muted; ctx.textAlign = 'right';
    ctx.fillText(`${v}°`, labelX, py(v) + 4);
  }
}
function hourTicks(ctx: Ctx, t0: number, t1: number, step: number, px: (t: number) => number, y: number) {
  ctx.fillStyle = C.muted; ctx.textAlign = 'center';
  for (let t = t0; t <= t1; t += step) ctx.fillText(hhmm(t), px(t), y);
}
function strokePath(ctx: Ctx, n: number, x: (i: number) => number, y: (i: number) => number) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) { if (i === 0) ctx.moveTo(x(i), y(i)); else ctx.lineTo(x(i), y(i)); }
  ctx.stroke();
}

const Row: React.FC<{ label: string; value: string; children: React.ReactNode }> = ({ label, value, children }) => (
  <label className="blg-gp-row"><span>{label}</span>{children}<b>{value}</b></label>
);

// ============================================================
// 1. One Gaussian
// ============================================================
export function GPBell() {
  const { t, lang } = useT();
  const [mu, setMu] = useState(20);
  const [sigma, setSigma] = useState(2.5);
  const [samples, setSamples] = useState<{ x: number; born: number }[]>([]);
  const [falling, setFalling] = useState(false);
  const FALL = 520;

  const { ref, redraw } = useCanvas((ctx, W, H) => {
    const X0 = 0, X1 = 40, padL = 14, padR = 14, base = H - 62, top = 12;
    const px = (x: number) => padL + ((x - X0) / (X1 - X0)) * (W - padL - padR);
    const ymax = pdf(0, 0, 1);
    const py = (y: number) => base - (y / ymax) * (base - top);
    ctx.lineWidth = 1;
    for (let v = 0; v <= 40; v += 5) {
      ctx.strokeStyle = C.grid;
      ctx.beginPath(); ctx.moveTo(px(v), top); ctx.lineTo(px(v), base); ctx.stroke();
      ctx.fillStyle = C.muted; ctx.textAlign = 'center';
      ctx.fillText(`${v}°`, px(v), base + 16);
    }
    ctx.strokeStyle = C.axis;
    ctx.beginPath(); ctx.moveTo(padL, base); ctx.lineTo(W - padR, base); ctx.stroke();
    const N = 400;
    ctx.fillStyle = C.teal; ctx.globalAlpha = 0.12;
    ctx.beginPath(); ctx.moveTo(px(X0), base);
    for (let i = 0; i <= N; i++) { const x = X0 + ((X1 - X0) * i) / N; ctx.lineTo(px(x), py(pdf(x, mu, sigma))); }
    ctx.lineTo(px(X1), base); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = C.teal; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    strokePath(ctx, N + 1, (i) => px(X0 + ((X1 - X0) * i) / N), (i) => py(pdf(X0 + ((X1 - X0) * i) / N, mu, sigma)));
    ctx.setLineDash([4, 4]); ctx.strokeStyle = C.muted; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(px(mu), py(pdf(mu, mu, sigma))); ctx.lineTo(px(mu), base); ctx.stroke();
    ctx.setLineDash([]);
    const yb = base + 32;
    ctx.strokeStyle = C.text; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px(mu - sigma), yb); ctx.lineTo(px(mu + sigma), yb);
    ctx.moveTo(px(mu - sigma), yb - 4); ctx.lineTo(px(mu - sigma), yb + 4);
    ctx.moveTo(px(mu + sigma), yb - 4); ctx.lineTo(px(mu + sigma), yb + 4);
    ctx.stroke();
    ctx.fillStyle = C.text; ctx.textAlign = 'center';
    ctx.fillText('μ ± σ', px(mu), yb + 17);
    // samples fall from the curve onto the axis
    const now = performance.now();
    ctx.fillStyle = C.gold;
    samples.forEach((s, k) => {
      if (s.x < X0 || s.x > X1) return;
      const p = Math.min(1, (now - s.born) / FALL), e = 1 - (1 - p) ** 3;
      const rest = base - 6 - ((k * 7) % 18), start = py(pdf(s.x, mu, sigma));
      ctx.globalAlpha = 0.8;
      ctx.beginPath(); ctx.arc(px(s.x), start + (rest - start) * e, 3.6, 0, 2 * Math.PI); ctx.fill();
    });
    ctx.globalAlpha = 1;
  });

  useTicker(ref, falling, () => {
    redraw();
    const now = performance.now();
    if (samples.every((s) => now - s.born >= FALL)) setFalling(false);
  });

  const add = (n: number) => {
    const still = prefersReduced();
    const born = performance.now() - (still ? FALL : 0);
    setSamples((prev) => [...prev, ...Array.from({ length: n }, (_, i) => ({ x: mu + sigma * randn(), born: born + (still ? 0 : i * 22) }))].slice(-300));
    if (!still) setFalling(true);
  };
  const inside = samples.filter((s) => Math.abs(s.x - mu) <= sigma).length;

  return (
    <figure className="blg-viz blg-gp">
      <div className="blg-viz-stage"><canvas ref={ref} className="blg-gp-cv h280" role="img" aria-label={t.bell.aria} /></div>
      <div className="blg-viz-controls blg-gp-controls">
        <Row label={t.bell.mu} value={`${num(mu, 1, lang)} °C`}>
          <input type="range" min={10} max={30} step={0.5} value={mu} onChange={(e) => { setMu(+e.target.value); setSamples([]); }} />
        </Row>
        <Row label={t.bell.sigma} value={`${num(sigma, 1, lang)} °C`}>
          <input type="range" min={1} max={6} step={0.1} value={sigma} onChange={(e) => { setSigma(+e.target.value); setSamples([]); }} />
        </Row>
        <div className="blg-gp-btns">
          <button className="blg-btn" onClick={() => add(1)}>{t.bell.draw1}</button>
          <button className="blg-btn" onClick={() => add(20)}>{t.bell.draw20}</button>
          <button className="blg-btn" onClick={() => setSamples([])}>{t.bell.clear}</button>
          <span className="blg-gp-info">{samples.length ? t.bell.info(samples.length, Math.round((100 * inside) / samples.length)) : t.bell.none}</span>
        </div>
      </div>
      <figcaption><b>{t.bell.capTitle}</b> {t.bell.cap}</figcaption>
    </figure>
  );
}

// ---------- shared by the two-variable figures ----------
type Frame = { ox: number; oy: number; S: number; px: (v: number) => number; py: (v: number) => number };
function squareFrame(ctx: Ctx, ox: number, oy: number, S: number, xTicks: boolean): Frame {
  const px = (v: number) => ox + ((v - LO) / (HI - LO)) * S;
  const py = (v: number) => oy + S - ((v - LO) / (HI - LO)) * S;
  ctx.lineWidth = 1;
  for (let v = LO; v <= HI; v += 5) {
    ctx.strokeStyle = C.grid;
    ctx.beginPath();
    if (xTicks) { ctx.moveTo(px(v), oy); ctx.lineTo(px(v), oy + S); }
    ctx.moveTo(ox, py(v)); ctx.lineTo(ox + S, py(v));
    ctx.stroke();
    ctx.fillStyle = C.muted;
    if (xTicks) { ctx.textAlign = 'center'; ctx.fillText(`${v}°`, px(v), oy + S + 15); }
    ctx.textAlign = 'right'; ctx.fillText(`${v}°`, ox - 6, py(v) + 4);
  }
  ctx.strokeStyle = C.axis; ctx.strokeRect(ox, oy, S, S);
  return { ox, oy, S, px, py };
}
function ellipse(ctx: Ctx, f: Frame, rho: number, k: number) {
  const c = Math.sqrt(1 - rho * rho);
  ctx.beginPath();
  for (let j = 0; j <= 120; j++) {
    const th = (2 * Math.PI * j) / 120, z1 = k * Math.cos(th), z2 = k * Math.sin(th);
    const X = f.px(MU + SG * z1), Y = f.py(MU + SG * (rho * z1 + c * z2));
    if (j === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
  }
  ctx.closePath(); ctx.stroke();
}

// ============================================================
// 2. Two correlated numbers
// ============================================================
export function GPPair() {
  const { t, lang } = useT();
  const [rho, setRho] = useState(0);
  const [Z, setZ] = useState(() => Array.from({ length: 260 }, () => [randn(), randn()]));

  const { ref } = useCanvas((ctx, W, H) => {
    const S = Math.min(W - 70, H - 44), ox = (W - S) / 2 + 14, oy = 6;
    const f = squareFrame(ctx, ox, oy, S, true);
    ctx.fillStyle = C.text; ctx.textAlign = 'center';
    ctx.fillText(t.pair.x, ox + S / 2, oy + S + 33);
    ctx.save(); ctx.translate(ox - 40, oy + S / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(t.pair.y, 0, 0); ctx.restore();
    const c = Math.sqrt(1 - rho * rho);
    ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, S, S); ctx.clip();
    ctx.fillStyle = C.gold; ctx.globalAlpha = 0.55;
    for (const z of Z) { ctx.beginPath(); ctx.arc(f.px(MU + SG * z[0]), f.py(MU + SG * (rho * z[0] + c * z[1])), 2.8, 0, 2 * Math.PI); ctx.fill(); }
    ctx.globalAlpha = 1; ctx.strokeStyle = C.teal; ctx.lineWidth = 2;
    ellipse(ctx, f, rho, 1);
    ctx.setLineDash([5, 4]); ellipse(ctx, f, rho, 2); ctx.setLineDash([]);
    ctx.restore();
  });

  return (
    <figure className="blg-viz blg-gp">
      <div className="blg-viz-stage"><canvas ref={ref} className="blg-gp-cv h380" role="img" aria-label={t.pair.aria} /></div>
      <div className="blg-gp-legend">
        <span><i className="dot" style={{ background: C.gold }} />{t.pair.lgSample}</span>
        <span><i className="ln" style={{ borderColor: C.teal }} />{t.pair.lgRegion}</span>
      </div>
      <div className="blg-viz-controls blg-gp-controls">
        <Row label={t.pair.rho} value={num(rho, 2, lang)}>
          <input type="range" min={-0.95} max={0.95} step={0.05} value={rho} onChange={(e) => setRho(+e.target.value)} />
        </Row>
        <div className="blg-gp-btns">
          <button className="blg-btn" onClick={() => setZ(Array.from({ length: 260 }, () => [randn(), randn()]))}>{t.pair.resample}</button>
        </div>
      </div>
      <figcaption><b>{t.pair.capTitle}</b> {t.pair.cap}</figcaption>
    </figure>
  );
}

// ============================================================
// 3. Conditioning = slicing the cloud
// ============================================================
export function GPSlice() {
  const { t, lang } = useT();
  const [rho, setRho] = useState(0.9);
  const [obs, setObs] = useState(26);
  const Z = useMemo(() => Array.from({ length: 650 }, () => [randn(), randn()]), []);
  const pm = MU + rho * (obs - MU), ps = SG * Math.sqrt(1 - rho * rho);

  const { ref } = useCanvas((ctx, W, H) => {
    const PW = Math.min(170, W * 0.27), ox = 40, oy = 6, S = Math.min(W - ox - PW - 22, H - 44), pxo = ox + S + 16;
    const f = squareFrame(ctx, ox, oy, S, true);
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
    for (let v = LO; v <= HI; v += 5) { ctx.beginPath(); ctx.moveTo(ox + S, f.py(v)); ctx.lineTo(pxo + PW, f.py(v)); ctx.stroke(); }
    ctx.fillStyle = C.text; ctx.textAlign = 'center';
    ctx.fillText(t.slice.x, ox + S / 2, oy + S + 33);
    ctx.fillText(t.slice.panel, pxo + PW / 2, oy + S + 33);
    ctx.save(); ctx.translate(11, oy + S / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(t.slice.y, 0, 0); ctx.restore();
    const c = Math.sqrt(1 - rho * rho), bw = 0.5;
    ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, S, S); ctx.clip();
    for (const z of Z) {
      const a = MU + SG * z[0], b = MU + SG * (rho * z[0] + c * z[1]), hit = Math.abs(a - obs) <= bw;
      ctx.fillStyle = hit ? C.gold : C.muted; ctx.globalAlpha = hit ? 0.95 : 0.25;
      ctx.beginPath(); ctx.arc(f.px(a), f.py(b), hit ? 3.4 : 2.3, 0, 2 * Math.PI); ctx.fill();
    }
    ctx.globalAlpha = 0.1; ctx.fillStyle = C.gold;
    ctx.fillRect(f.px(obs - bw), oy, f.px(obs + bw) - f.px(obs - bw), S);
    ctx.globalAlpha = 1; ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(f.px(obs), oy); ctx.lineTo(f.px(obs), oy + S); ctx.stroke();
    ctx.restore();
    // beliefs, drawn sideways on the shared temperature axis. One fixed scale, so
    // a narrower belief really is taller: the area under each curve stays 1.
    ctx.strokeStyle = C.axis; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pxo, oy); ctx.lineTo(pxo, oy + S); ctx.stroke();
    const peak = pdf(0, 0, SG * Math.sqrt(1 - 0.95 * 0.95));
    const pw = (v: number) => pxo + (v / peak) * PW * 0.94;
    const M = 600, yv = (j: number) => LO + ((HI - LO) * j) / M;
    ctx.setLineDash([5, 4]); ctx.strokeStyle = C.muted; ctx.lineWidth = 2;
    strokePath(ctx, M + 1, (j) => pw(pdf(yv(j), MU, SG)), (j) => f.py(yv(j)));
    ctx.setLineDash([]);
    ctx.fillStyle = C.teal; ctx.globalAlpha = 0.14;
    ctx.beginPath(); ctx.moveTo(pxo, f.py(LO));
    for (let j = 0; j <= M; j++) ctx.lineTo(pw(pdf(yv(j), pm, ps)), f.py(yv(j)));
    ctx.lineTo(pxo, f.py(HI)); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = C.teal; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    strokePath(ctx, M + 1, (j) => pw(pdf(yv(j), pm, ps)), (j) => f.py(yv(j)));
    ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(f.px(obs), f.py(pm)); ctx.lineTo(pxo, f.py(pm)); ctx.stroke();
    ctx.setLineDash([]);
  });

  return (
    <figure className="blg-viz blg-gp">
      <div className="blg-viz-stage"><canvas ref={ref} className="blg-gp-cv h400" role="img" aria-label={t.slice.aria} /></div>
      <div className="blg-gp-stats">
        <div className="blg-gp-stat"><span>{t.slice.before}</span><b>{num(MU, 1, lang)} ± {num(SG, 1, lang)} °C</b></div>
        <div className="blg-gp-stat"><span>{t.slice.after}</span><b>{num(pm, 1, lang)} ± {num(ps, 1, lang)} °C</b></div>
      </div>
      <div className="blg-viz-controls blg-gp-controls">
        <Row label={t.slice.rho} value={num(rho, 2, lang)}>
          <input type="range" min={-0.95} max={0.95} step={0.05} value={rho} onChange={(e) => setRho(+e.target.value)} />
        </Row>
        <Row label={t.slice.obs} value={`${num(obs, 1, lang)} °C`}>
          <input type="range" min={12} max={28} step={0.5} value={obs} onChange={(e) => setObs(+e.target.value)} />
        </Row>
      </div>
      <figcaption><b>{t.slice.capTitle}</b> {t.slice.cap}</figcaption>
    </figure>
  );
}

// ============================================================
// 4. The same sample as a point and as a line
// ============================================================
export function GPLines() {
  const { t, lang } = useT();
  const clampZ = () => Math.max(-2.8, Math.min(2.8, randn()));
  const [rho, setRho] = useState(0);
  const [Z, setZ] = useState(() => [[clampZ(), clampZ()]]);
  const c = Math.sqrt(1 - rho * rho);
  const pts = Z.map((z) => [MU + SG * z[0], MU + SG * (rho * z[0] + c * z[1])]);

  const left = useCanvas((ctx, W, H) => {
    const S = Math.min(W - 44, H - 40), ox = 38 + (W - 44 - S) / 2, oy = 6;
    const f = squareFrame(ctx, ox, oy, S, true);
    ctx.fillStyle = C.text; ctx.textAlign = 'center'; ctx.fillText(t.lines.left, ox + S / 2, oy + S + 32);
    ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, S, S); ctx.clip();
    ctx.strokeStyle = C.teal; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ellipse(ctx, f, rho, 2); ctx.setLineDash([]);
    ctx.restore();
    pts.forEach((p, i) => {
      const last = i === pts.length - 1;
      ctx.globalAlpha = last ? 1 : 0.4; ctx.fillStyle = last ? C.gold : C.muted;
      ctx.beginPath(); ctx.arc(f.px(p[0]), f.py(p[1]), last ? 5 : 3, 0, 2 * Math.PI); ctx.fill();
    });
    ctx.globalAlpha = 1;
  });

  const right = useCanvas((ctx, W, H) => {
    const S = Math.min(W - 44, H - 40), ox = 38 + (W - 44 - S) / 2, oy = 6;
    const f = squareFrame(ctx, ox, oy, S, false);
    const tA = ox + S * 0.25, tB = ox + S * 0.75;
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(tA, oy); ctx.lineTo(tA, oy + S); ctx.moveTo(tB, oy); ctx.lineTo(tB, oy + S); ctx.stroke();
    ctx.fillStyle = C.muted; ctx.textAlign = 'center';
    ctx.fillText('12:00', tA, oy + S + 15); ctx.fillText('13:00', tB, oy + S + 15);
    ctx.fillStyle = C.text; ctx.fillText(t.lines.right, ox + S / 2, oy + S + 32);
    pts.forEach((p, i) => {
      const last = i === pts.length - 1;
      ctx.globalAlpha = last ? 1 : 0.4; ctx.fillStyle = ctx.strokeStyle = last ? C.gold : C.muted;
      ctx.lineWidth = last ? 2.5 : 1.2;
      ctx.beginPath(); ctx.moveTo(tA, f.py(p[0])); ctx.lineTo(tB, f.py(p[1])); ctx.stroke();
      ctx.beginPath(); ctx.arc(tA, f.py(p[0]), last ? 5 : 3, 0, 2 * Math.PI); ctx.fill();
      ctx.beginPath(); ctx.arc(tB, f.py(p[1]), last ? 5 : 3, 0, 2 * Math.PI); ctx.fill();
    });
    ctx.globalAlpha = 1;
    const p = pts[pts.length - 1];
    if (p) {
      ctx.fillStyle = C.text; ctx.textAlign = 'left';
      ctx.fillText(`${num(p[0], 1, lang)}°`, tA + 8, f.py(p[0]) - 8);
      ctx.fillText(`${num(p[1], 1, lang)}°`, tB + 8, f.py(p[1]) - 8);
    }
  });

  const add = (n: number) => setZ((prev) => [...prev, ...Array.from({ length: n }, () => [clampZ(), clampZ()])].slice(-40));

  return (
    <figure className="blg-viz blg-gp">
      <div className="blg-viz-stage blg-gp-duo">
        <canvas ref={left.ref} className="blg-gp-cv sq" role="img" aria-label={t.lines.ariaL} />
        <canvas ref={right.ref} className="blg-gp-cv sq" role="img" aria-label={t.lines.ariaR} />
      </div>
      <div className="blg-viz-controls blg-gp-controls">
        <Row label={t.lines.rho} value={num(rho, 2, lang)}>
          <input type="range" min={-0.95} max={0.95} step={0.05} value={rho} onChange={(e) => setRho(+e.target.value)} />
        </Row>
        <div className="blg-gp-btns">
          <button className="blg-btn" onClick={() => add(1)}>{t.lines.one}</button>
          <button className="blg-btn" onClick={() => add(10)}>{t.lines.ten}</button>
          <button className="blg-btn" onClick={() => setZ([[clampZ(), clampZ()]])}>{t.lines.clear}</button>
        </div>
      </div>
      <figcaption><b>{t.lines.capTitle}</b> {t.lines.cap}</figcaption>
    </figure>
  );
}

// ============================================================
// 5. Many points, one distance rule
// ============================================================
const T0 = 8, T1 = 20;
const MANY_G = 61, MANY_ELL = 2;
const MANY_NS = [2, 3, 4, 5, 7, 11, 16, 31, 61]; // n - 1 divides 60, so every n is a subset of the 61-point grid

export function GPMany() {
  const { t, lang } = useT();
  const ts = useMemo(() => linspace(T0, T1, MANY_G), []);
  const L = useMemo(() => priorChol(ts, MANY_ELL), [ts]);
  const draw1 = useCallback(() => { const z = zPair(MANY_G); return pathFrom(L, z, 0, MANY_G); }, [L]);
  const [idx, setIdx] = useState(0);
  const [paths, setPaths] = useState<Float64Array[]>(() => []);
  useEffect(() => { setPaths([draw1()]); }, [draw1]);
  const n = MANY_NS[idx], step = (MANY_G - 1) / (n - 1);

  const { ref } = useCanvas((ctx, W, H) => {
    const ox = 40, oy = 8, PW = W - ox - 12, PH = H - oy - 28;
    const px = (tt: number) => ox + ((tt - T0) / (T1 - T0)) * PW;
    const py = (v: number) => oy + PH - ((v - LO) / (HI - LO)) * PH;
    tempGrid(ctx, ox, ox + PW, py, ox - 6);
    hourTicks(ctx, T0, T1, W < 460 ? 4 : 2, px, oy + PH + 17);
    ctx.strokeStyle = C.axis; ctx.beginPath(); ctx.moveTo(ox, oy + PH); ctx.lineTo(ox + PW, oy + PH); ctx.stroke();
    if (n <= 16) {
      ctx.strokeStyle = C.grid;
      for (let g = 0; g < n; g++) { const gi = Math.round(g * step); ctx.beginPath(); ctx.moveTo(px(ts[gi]), oy); ctx.lineTo(px(ts[gi]), oy + PH); ctx.stroke(); }
    }
    ctx.save(); ctx.beginPath(); ctx.rect(ox - 6, oy, PW + 12, PH); ctx.clip();
    paths.forEach((f, s) => {
      const last = s === paths.length - 1;
      ctx.globalAlpha = last ? 1 : 0.4; ctx.strokeStyle = ctx.fillStyle = last ? C.gold : C.muted;
      ctx.lineWidth = last ? 2 : 1.3; ctx.lineJoin = 'round';
      strokePath(ctx, n, (q) => px(ts[Math.round(q * step)]), (q) => py(MU + SG * f[Math.round(q * step)]));
      const rad = n <= 16 ? (last ? 4.5 : 3) : n <= 31 ? (last ? 3 : 2) : 0;
      if (rad > 0) for (let q = 0; q < n; q++) { const qi = Math.round(q * step); ctx.beginPath(); ctx.arc(px(ts[qi]), py(MU + SG * f[qi]), rad, 0, 2 * Math.PI); ctx.fill(); }
    });
    ctx.restore(); ctx.globalAlpha = 1;
  });

  return (
    <figure className="blg-viz blg-gp">
      <div className="blg-gp-stats four">
        {[1, 2, 4, 6].map((h) => (
          <div className="blg-gp-stat" key={h}><span>{t.many.apart(h)}</span><b>ρ = {num(rbf(0, h, MANY_ELL), 2, lang)}</b></div>
        ))}
      </div>
      <div className="blg-viz-stage"><canvas ref={ref} className="blg-gp-cv h320" role="img" aria-label={t.many.aria} /></div>
      <div className="blg-viz-controls blg-gp-controls">
        <Row label={t.many.points} value={String(n)}>
          <input type="range" min={0} max={MANY_NS.length - 1} step={1} value={idx} onChange={(e) => setIdx(+e.target.value)} />
        </Row>
        <div className="blg-gp-btns">
          <button className="blg-btn" onClick={() => setPaths((p) => [...p, draw1()].slice(-5))}>{t.many.one}</button>
          <button className="blg-btn" onClick={() => setPaths([draw1()])}>{t.many.clear}</button>
          <span className="blg-gp-info">{t.many.note}</span>
        </div>
      </div>
      <figcaption><b>{t.many.capTitle}</b> {t.many.cap}</figcaption>
    </figure>
  );
}

// ============================================================
// 6. The kernel and its length scale
// ============================================================
const SAMPLE_COLORS = [C.gold, C.lime, C.violet];
const SAMPLE_DASH: number[][] = [[], [7, 3], [2, 3]];

export function GPKernel() {
  const { t, lang } = useT();
  const G = 61;
  const ts = useMemo(() => linspace(T0, T1, G), []);
  const [ell, setEll] = useState(2);
  const [zs, setZs] = useState(() => [zPair(G), zPair(G), zPair(G)]);
  const [playing, setPlaying] = useState(() => !prefersReduced());
  const L = useMemo(() => priorChol(ts, ell), [ts, ell]);
  const phase = useRef(0);

  const left = useCanvas((ctx, W, H) => {
    const ox = 36, oy = 8, PW = W - ox - 10, PH = H - oy - 46, DMAX = 8;
    const kx = (d: number) => ox + (d / DMAX) * PW, ky = (v: number) => oy + PH - v * PH;
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const v = g / 4;
      ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(ox, ky(v)); ctx.lineTo(ox + PW, ky(v)); ctx.stroke();
      ctx.fillStyle = C.muted; ctx.textAlign = 'right'; ctx.fillText(num(v, 2, lang), ox - 5, ky(v) + 4);
    }
    ctx.textAlign = 'center';
    for (let h = 0; h <= DMAX; h += 2) ctx.fillText(String(h), kx(h), oy + PH + 16);
    ctx.fillStyle = C.text; ctx.fillText(`${t.kernel.gap} → ρ`, ox + PW / 2, oy + PH + 35);
    ctx.strokeStyle = C.axis; ctx.beginPath(); ctx.moveTo(ox, oy + PH); ctx.lineTo(ox + PW, oy + PH); ctx.stroke();
    const N = 200, d = (i: number) => (DMAX * i) / N;
    ctx.fillStyle = C.teal; ctx.globalAlpha = 0.12;
    ctx.beginPath(); ctx.moveTo(kx(0), ky(0));
    for (let i = 0; i <= N; i++) ctx.lineTo(kx(d(i)), ky(rbf(0, d(i), ell)));
    ctx.lineTo(kx(DMAX), ky(0)); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = C.teal; ctx.lineWidth = 2;
    strokePath(ctx, N + 1, (i) => kx(d(i)), (i) => ky(rbf(0, d(i), ell)));
    ctx.setLineDash([3, 3]); ctx.strokeStyle = C.text; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(kx(ell), ky(0)); ctx.lineTo(kx(ell), ky(Math.exp(-0.5))); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = C.text; ctx.textAlign = 'left'; ctx.fillText('ℓ', kx(ell) + 4, ky(0) - 6);
  });

  const right = useCanvas((ctx, W, H) => {
    const ox = 38, oy = 8, PW = W - ox - 10, PH = H - oy - 46;
    const px = (tt: number) => ox + ((tt - T0) / (T1 - T0)) * PW;
    const py = (v: number) => oy + PH - ((v - LO) / (HI - LO)) * PH;
    tempGrid(ctx, ox, ox + PW, py, ox - 6);
    hourTicks(ctx, T0, T1, 4, px, oy + PH + 16);
    ctx.fillStyle = C.text; ctx.textAlign = 'center'; ctx.fillText(t.kernel.smp, ox + PW / 2, oy + PH + 35);
    ctx.strokeStyle = C.axis; ctx.beginPath(); ctx.moveTo(ox, oy + PH); ctx.lineTo(ox + PW, oy + PH); ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, PW, PH); ctx.clip();
    zs.forEach((z, s) => {
      const f = pathFrom(L, z, phase.current, G);
      ctx.strokeStyle = SAMPLE_COLORS[s]; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.setLineDash(SAMPLE_DASH[s]);
      strokePath(ctx, G, (i) => px(ts[i]), (i) => py(MU + SG * f[i]));
    });
    ctx.setLineDash([]); ctx.restore();
  });

  useTicker(right.ref, playing, (dt) => { phase.current += dt * 0.00055; right.redraw(); });

  return (
    <figure className="blg-viz blg-gp">
      <div className="blg-viz-stage blg-gp-split">
        <canvas ref={left.ref} className="blg-gp-cv h300 narrow" role="img" aria-label={t.kernel.ariaL} />
        <canvas ref={right.ref} className="blg-gp-cv h300 wide" role="img" aria-label={t.kernel.ariaR} />
      </div>
      <div className="blg-viz-controls blg-gp-controls">
        <Row label={t.kernel.ell} value={`${num(ell, 1, lang)} h`}>
          <input type="range" min={0.1} max={6} step={0.1} value={ell} onChange={(e) => setEll(+e.target.value)} />
        </Row>
        <div className="blg-gp-btns">
          <button className="blg-btn" onClick={() => setZs([zPair(G), zPair(G), zPair(G)])}>{t.kernel.resample}</button>
          <button className={'blg-btn' + (playing ? ' on' : '')} aria-pressed={playing} onClick={() => setPlaying((p) => !p)}>{playing ? t.pause : t.play}</button>
          <span className="blg-gp-info">{t.kernel.read(num(rbf(0, 1, ell), 2, lang))}</span>
        </div>
      </div>
      <figcaption><b>{t.kernel.capTitle}</b> {t.kernel.cap}</figcaption>
    </figure>
  );
}

// ============================================================
// 7. GP regression: condition the whole curve on measurements
// ============================================================
export function GPRegression() {
  const { t, lang } = useT();
  const G = 81, NOISE = 1e-4;
  const ts = useMemo(() => linspace(T0, T1, G), []);
  const [ell, setEll] = useState(2);
  const [obs, setObs] = useState<number[][]>([[8, 26]]);
  const [gt, setGt] = useState(11);
  const [gv, setGv] = useState(23);
  const [zs, setZs] = useState(() => [zPair(G), zPair(G), zPair(G)]);
  const [playing, setPlaying] = useState(() => !prefersReduced());
  const phase = useRef(0);
  const geo = useRef({ ox: 0, oy: 0, PW: 1, PH: 1 });

  // Posterior in unit-variance coordinates: mean = Ks Ko^-1 y, cov = Kss - Ks Ko^-1 Ks^T,
  // both through one Cholesky factor of Ko (V = Lo^-1 Ks^T).
  const post = useMemo(() => {
    const m = obs.length, mean = new Float64Array(G), Cv: Float64Array[] = [];
    for (let i = 0; i < G; i++) {
      Cv.push(new Float64Array(G));
      for (let j = 0; j < G; j++) Cv[i][j] = rbf(ts[i], ts[j], ell) + (i === j ? 1e-6 : 0);
    }
    if (m > 0) {
      const Ko: Float64Array[] = [];
      for (let a = 0; a < m; a++) {
        Ko.push(new Float64Array(m));
        for (let b = 0; b < m; b++) Ko[a][b] = rbf(obs[a][0], obs[b][0], ell) + (a === b ? NOISE : 0);
      }
      const Lo = chol(Ko, m);
      const w = forwardSolve(Lo, Float64Array.from(obs, (o) => (o[1] - MU) / SG), m);
      const V = ts.map((tj) => forwardSolve(Lo, Float64Array.from(obs, (o) => rbf(o[0], tj, ell)), m));
      for (let p = 0; p < G; p++) {
        let s0 = 0;
        for (let a = 0; a < m; a++) s0 += V[p][a] * w[a];
        mean[p] = s0;
        for (let q = 0; q <= p; q++) {
          let s1 = 0;
          for (let a = 0; a < m; a++) s1 += V[p][a] * V[q][a];
          Cv[p][q] -= s1; Cv[q][p] = Cv[p][q];
        }
      }
    }
    const sd = Float64Array.from({ length: G }, (_, e) => Math.sqrt(Math.max(Cv[e][e] - 1e-6, 0)));
    return { mean, sd, Lc: chol(Cv, G) };
  }, [ts, ell, obs]);

  const { ref, redraw } = useCanvas((ctx, W, H) => {
    const ox = 40, oy = 8, PW = W - ox - 12, PH = H - oy - 28;
    geo.current = { ox, oy, PW, PH };
    const px = (tt: number) => ox + ((tt - T0) / (T1 - T0)) * PW;
    const py = (v: number) => oy + PH - ((v - LO) / (HI - LO)) * PH;
    tempGrid(ctx, ox, ox + PW, py, ox - 6);
    hourTicks(ctx, T0, T1, W < 460 ? 4 : 2, px, oy + PH + 17);
    ctx.strokeStyle = C.axis; ctx.beginPath(); ctx.moveTo(ox, oy + PH); ctx.lineTo(ox + PW, oy + PH); ctx.stroke();
    const { mean, sd, Lc } = post;
    ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, PW, PH); ctx.clip();
    ctx.fillStyle = C.teal; ctx.globalAlpha = 0.17;
    ctx.beginPath();
    for (let g = 0; g < G; g++) { const Y = py(MU + SG * (mean[g] + 2 * sd[g])); if (g === 0) ctx.moveTo(px(ts[g]), Y); else ctx.lineTo(px(ts[g]), Y); }
    for (let g = G - 1; g >= 0; g--) ctx.lineTo(px(ts[g]), py(MU + SG * (mean[g] - 2 * sd[g])));
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.85; ctx.strokeStyle = C.gold; ctx.lineWidth = 1.4; ctx.setLineDash([5, 3]);
    zs.forEach((z) => {
      const f = pathFrom(Lc, z, phase.current, G);
      strokePath(ctx, G, (i) => px(ts[i]), (i) => py(MU + SG * (mean[i] + f[i])));
    });
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    ctx.strokeStyle = C.teal; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
    strokePath(ctx, G, (i) => px(ts[i]), (i) => py(MU + SG * mean[i]));
    ctx.restore();
    obs.forEach((o) => {
      ctx.fillStyle = C.surface; ctx.beginPath(); ctx.arc(px(o[0]), py(o[1]), 7, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(px(o[0]), py(o[1]), 4.6, 0, 2 * Math.PI); ctx.fill();
    });
    ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(px(gt), py(gv), 6, 0, 2 * Math.PI); ctx.stroke();
  });

  useTicker(ref, playing, (dt) => { phase.current += dt * 0.00055; redraw(); });

  // Same hour again overwrites that measurement: two values at one time would make Ko singular.
  const put = (tt: number, v: number) => setObs((prev) => {
    const i = prev.findIndex((o) => Math.abs(o[0] - tt) < 0.15);
    if (i >= 0) return prev.map((o, k) => (k === i ? [o[0], v] : o));
    return prev.length >= 25 ? prev : [...prev, [tt, v]];
  });
  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const { ox, oy, PW, PH } = geo.current;
    if (x < ox || x > ox + PW || y < oy || y > oy + PH) return;
    const hit = obs.findIndex((o) => Math.hypot(ox + ((o[0] - T0) / (T1 - T0)) * PW - x, oy + PH - ((o[1] - LO) / (HI - LO)) * PH - y) < 11);
    if (hit >= 0) { setObs((prev) => prev.filter((_, k) => k !== hit)); return; }
    put(Math.round((T0 + ((x - ox) / PW) * (T1 - T0)) * 100) / 100, Math.round((LO + ((oy + PH - y) / PH) * (HI - LO)) * 10) / 10);
  };

  return (
    <figure className="blg-viz blg-gp">
      <div className="blg-gp-legend">
        <span><i className="ln" style={{ borderColor: C.teal }} />{t.reg.lgMean}</span>
        <span><i className="sw" style={{ background: C.teal }} />{t.reg.lgBand}</span>
        <span><i className="ln dashed" style={{ borderColor: C.gold }} />{t.reg.lgPaths}</span>
        <span><i className="dot" style={{ background: C.ink }} />{t.reg.lgObs}</span>
        <span><i className="ring" />{t.reg.lgGhost}</span>
      </div>
      <div className="blg-viz-stage"><canvas ref={ref} className="blg-gp-cv h360 click" role="img" aria-label={t.reg.aria} onClick={onClick} /></div>
      <div className="blg-viz-controls blg-gp-controls">
        <Row label={t.reg.ell} value={`${num(ell, 1, lang)} h`}>
          <input type="range" min={0.3} max={6} step={0.1} value={ell} onChange={(e) => setEll(+e.target.value)} />
        </Row>
        <div className="blg-gp-box">
          <Row label={t.reg.time} value={hhmm(gt)}>
            <input type="range" min={T0} max={T1} step={0.25} value={gt} onChange={(e) => setGt(+e.target.value)} />
          </Row>
          <Row label={t.reg.temp} value={`${num(gv, 1, lang)} °C`}>
            <input type="range" min={LO} max={HI} step={0.5} value={gv} onChange={(e) => setGv(+e.target.value)} />
          </Row>
          <div className="blg-gp-btns">
            <button className="blg-btn on" onClick={() => put(gt, gv)}>+ {t.reg.add}</button>
            <button className="blg-btn" onClick={() => setObs((p) => p.slice(0, -1))}>{t.reg.undo}</button>
            <button className="blg-btn" onClick={() => setObs([])}>{t.reg.clearAll}</button>
            <span className="blg-gp-info">{t.reg.count(obs.length)}</span>
          </div>
        </div>
        <div className="blg-gp-btns">
          <button className="blg-btn" onClick={() => setZs([zPair(G), zPair(G), zPair(G)])}>{t.reg.resample}</button>
          <button className={'blg-btn' + (playing ? ' on' : '')} aria-pressed={playing} onClick={() => setPlaying((p) => !p)}>{playing ? t.pause : t.play}</button>
          <span className="blg-gp-info">{t.reg.hint}</span>
        </div>
      </div>
      <figcaption><b>{t.reg.capTitle}</b> {t.reg.cap}</figcaption>
    </figure>
  );
}

// A question the reader should answer before looking. Usage in MDX:
// <Predict q="What happens when ...?">The answer, as normal markdown.</Predict>
export const Predict: React.FC<{ q: string; children?: React.ReactNode }> = ({ q, children }) => {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="blg-gp-ask">
      <span className="tag">{t.predict.tag}</span>
      <p className="q">{q}</p>
      <button className="blg-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? t.predict.hide : t.predict.show}</button>
      {open && <div className="a">{children}</div>}
    </div>
  );
};
