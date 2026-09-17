import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Maximize2, Play } from 'lucide-react';
import { useLang } from '../i18n/LanguageContext';
import LanguageSwitcher from '../i18n/LanguageSwitcher';
import { DATA_BASE, NG_CLIENT, stateHash, type Lang, type PresetId } from './ngState';
import { PRESETS } from './presets';

// Full-page, self-hosted Neuroglancer showing the thesis result: a LICONN
// expansion-microscopy test volume, its published reference segmentation and the
// AcRLSD prediction. The client lives in public/ng (same origin, so presets can
// drive the iframe's location); the data is fetched from Azure Blob Storage.

const PRESET_ORDER: PresetId[] = ['overview', 'reference', 'split', 'giants'];

const T = {
  en: {
    back: '← The thesis',
    eyebrow: 'Thesis result · interactive',
    title: 'AcRLSD segmentation of expanded brain tissue',
    lead: 'A held-out LICONN test block (36 x 13 x 12 µm), its published reference segmentation, and my AcRLSD prediction. This is the real Neuroglancer, reading the data straight from cloud storage.',
    layers: { raw: 'raw image', gt: 'reference', seg: 'prediction' },
    presets: { overview: 'Prediction', reference: 'Reference', split: 'Split error', giants: 'Giant objects' },
    presetHelp: {
      overview: 'The 25 largest predicted segments.',
      reference: 'The 25 largest reference segments.',
      split: 'One reference neurite that the prediction cuts into several pieces. Switch the reference layer on to compare.',
      giants: 'The three largest reference objects: sheet-like, probably glia, not neurites.',
    },
    load: 'Load the viewer',
    loadNote: 'Streams about 10 to 30 MB at first, more as you explore. Best on a desktop.',
    fullscreen: 'Open full screen',
    controls: 'Drag to pan slices, drag in 3D to rotate · Ctrl + scroll to zoom · scroll to move through slices · double-click a segment to show or hide it',
    narrow: 'The viewer is built for a large screen and a mouse. It will load here, but it is cramped.',
    noWebgl: 'This browser does not provide WebGL 2 with float render targets, which Neuroglancer needs. Try a current desktop Chrome, Firefox or Safari.',
    noData: 'The dataset has not been published yet.',
    credit: 'Image and reference segmentation: LICONN, Tavakoli et al., Nature 2025 (data doi:10.15479/AT:ISTA:18697, CC BY-NC-SA 4.0, shown here downsampled). Prediction: AcRLSD (Sheridan et al., Nature Methods 2023), trained by Mert Koca. Viewer: Neuroglancer, Google, Apache-2.0.',
  },
  tr: {
    back: '← Tez',
    eyebrow: 'Tez sonucu · etkileşimli',
    title: 'Genişletilmiş beyin dokusunda AcRLSD segmentasyonu',
    lead: 'Eğitimde hiç görülmemiş bir LICONN test bloğu (36 x 13 x 12 µm), yayınlanmış referans segmentasyonu ve benim AcRLSD tahminim. Bu gerçek Neuroglancer, veriyi doğrudan bulut depolamadan okuyor.',
    layers: { raw: 'ham görüntü', gt: 'referans', seg: 'tahmin' },
    presets: { overview: 'Tahmin', reference: 'Referans', split: 'Bölünme hatası', giants: 'Dev nesneler' },
    presetHelp: {
      overview: 'Tahmindeki en büyük 25 segment.',
      reference: 'Referanstaki en büyük 25 segment.',
      split: 'Tahminin birkaç parçaya böldüğü tek bir referans nörit. Karşılaştırmak için referans katmanını aç.',
      giants: 'Referanstaki en büyük üç nesne: yayvan yapılar, muhtemelen glia, nörit değil.',
    },
    load: 'Görüntüleyiciyi yükle',
    loadNote: 'Başta yaklaşık 10 ile 30 MB indirir, gezdikçe artar. Masaüstünde en iyi sonucu verir.',
    fullscreen: 'Tam ekran aç',
    controls: 'Kesitlerde sürükleyerek kaydır, 3B panelde sürükleyerek döndür · Ctrl + tekerlek ile yakınlaş · tekerlek ile kesitler arasında gez · bir segmenti göstermek ya da gizlemek için çift tıkla',
    narrow: 'Görüntüleyici büyük ekran ve fare için tasarlandı. Burada da açılır ama sıkışık olur.',
    noWebgl: 'Bu tarayıcı Neuroglancer\'ın ihtiyaç duyduğu WebGL 2 ve float render hedeflerini sunmuyor. Güncel bir masaüstü Chrome, Firefox ya da Safari dene.',
    noData: 'Veri seti henüz yayınlanmadı.',
    credit: 'Görüntü ve referans segmentasyon: LICONN, Tavakoli ve ark., Nature 2025 (veri doi:10.15479/AT:ISTA:18697, CC BY-NC-SA 4.0, burada küçültülmüş halde). Tahmin: AcRLSD (Sheridan ve ark., Nature Methods 2023), eğiten Mert Koca. Görüntüleyici: Neuroglancer, Google, Apache-2.0.',
  },
  de: {
    back: '← Die Arbeit',
    eyebrow: 'Ergebnis der Arbeit · interaktiv',
    title: 'AcRLSD-Segmentierung von expandiertem Hirngewebe',
    lead: 'Ein zurückgehaltener LICONN-Testblock (36 x 13 x 12 µm), seine veröffentlichte Referenzsegmentierung und meine AcRLSD-Vorhersage. Das ist das echte Neuroglancer, es liest die Daten direkt aus dem Cloud-Speicher.',
    layers: { raw: 'Rohbild', gt: 'Referenz', seg: 'Vorhersage' },
    presets: { overview: 'Vorhersage', reference: 'Referenz', split: 'Split-Fehler', giants: 'Riesenobjekte' },
    presetHelp: {
      overview: 'Die 25 größten vorhergesagten Segmente.',
      reference: 'Die 25 größten Referenzsegmente.',
      split: 'Ein Referenzneurit, den die Vorhersage in mehrere Stücke zerlegt. Zum Vergleich die Referenzebene einschalten.',
      giants: 'Die drei größten Referenzobjekte: flächig, vermutlich Glia, keine Neuriten.',
    },
    load: 'Viewer laden',
    loadNote: 'Lädt anfangs etwa 10 bis 30 MB, beim Erkunden mehr. Am besten am Desktop.',
    fullscreen: 'Im Vollbild öffnen',
    controls: 'Ziehen verschiebt die Schnitte, im 3D-Feld dreht es · Strg + Scrollen zoomt · Scrollen blättert durch die Schnitte · Doppelklick blendet ein Segment ein oder aus',
    narrow: 'Der Viewer ist für große Bildschirme und Maus gebaut. Er lädt auch hier, ist aber beengt.',
    noWebgl: 'Dieser Browser bietet kein WebGL 2 mit Float-Render-Zielen, das Neuroglancer benötigt. Bitte ein aktuelles Desktop-Chrome, Firefox oder Safari verwenden.',
    noData: 'Der Datensatz ist noch nicht veröffentlicht.',
    credit: 'Bild und Referenzsegmentierung: LICONN, Tavakoli et al., Nature 2025 (Daten doi:10.15479/AT:ISTA:18697, CC BY-NC-SA 4.0, hier herunterskaliert). Vorhersage: AcRLSD (Sheridan et al., Nature Methods 2023), trainiert von Mert Koca. Viewer: Neuroglancer, Google, Apache-2.0.',
  },
};

function hasWebGL2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    return !!gl && !!gl.getExtension('EXT_color_buffer_float');
  } catch {
    return false;
  }
}

const LAYER_DOT = { raw: '#9A9A9A', gt: '#FFD700', seg: '#D6FF4F' } as const;

export default function LsdViewerPage() {
  const { lang } = useLang();
  const t = T[lang as keyof typeof T] ?? T.en;
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const [preset, setPreset] = useState<PresetId>('overview');
  const [src, setSrc] = useState<string | null>(null); // set once, on "load"
  const [webgl, setWebgl] = useState(true);
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    setWebgl(hasWebGL2());
    const mq = window.matchMedia('(max-width: 767px)');
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    const prev = document.title;
    document.title = `${t.title} · Mertoshi`;
    return () => { document.title = prev; };
  }, [t.title]);

  const presets = PRESET_ORDER.filter((p) => p !== 'split' || PRESETS.split_example);

  const choose = useCallback((p: PresetId) => {
    setPreset(p);
    const win = iframeRef.current?.contentWindow;
    if (!src || !win) return;
    // Same document, new fragment: Neuroglancer picks it up on hashchange, so the
    // client and everything it has cached stay loaded.
    try {
      win.location.replace(NG_CLIENT + stateHash(p, lang as Lang));
    } catch {
      setSrc(NG_CLIENT + stateHash(p, lang as Lang));
    }
  }, [src, lang]);

  const openFull = () => {
    let hash = stateHash(preset, lang as Lang);
    try {
      // carry over wherever the visitor has navigated to
      hash = iframeRef.current?.contentWindow?.location.hash || hash;
    } catch { /* keep the preset */ }
    window.open(NG_CLIENT + hash, '_blank', 'noopener');
  };

  const ready = !!DATA_BASE && webgl;

  return (
    <div className="h-[100dvh] flex flex-col bg-[#0E0F11] text-[#A1A1A6] overflow-hidden">
      <header className="shrink-0 border-b border-[#23252B] px-4 md:px-6 pt-3 pb-3">
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/thesis"
            className="text-[10px] font-mono uppercase tracking-widest text-[#A1A1A6] hover:text-[#D6FF4F] transition-colors"
          >
            {t.back}
          </Link>
          <LanguageSwitcher />
        </div>

        <div className="mt-2 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-widest text-[#7C7E85]">{t.eyebrow}</div>
            <h1 className="font-heading text-xl md:text-2xl text-[#F5F5F5] leading-tight mt-0.5">{t.title}</h1>
            <p className="hidden md:block text-xs leading-relaxed mt-1.5 max-w-[860px]">{t.lead}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:justify-end shrink-0">
            {presets.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => choose(p)}
                title={t.presetHelp[p]}
                aria-pressed={p === preset}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold uppercase tracking-wider border transition-colors ${
                  p === preset
                    ? 'bg-[#F5F5F5] text-[#0E0F11] border-[#F5F5F5]'
                    : 'border-[#2c2f36] text-[#F5F5F5] hover:border-[#D6FF4F] hover:text-[#D6FF4F]'
                }`}
              >
                {t.presets[p]}
              </button>
            ))}
            {ready && (
              <button
                type="button"
                onClick={openFull}
                className="inline-flex items-center gap-1.5 px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#A1A1A6] hover:text-[#F5F5F5] transition-colors"
              >
                <Maximize2 size={13} strokeWidth={2} /> {t.fullscreen}
              </button>
            )}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
          {(['raw', 'gt', 'seg'] as const).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ background: LAYER_DOT[k] }} aria-hidden="true" />
              {t.layers[k]}
            </span>
          ))}
          <span className="text-[#7C7E85]">{t.presetHelp[preset]}</span>
        </div>
      </header>

      <main className="relative flex-1 min-h-0 bg-black">
        {src ? (
          <iframe
            ref={iframeRef}
            src={src}
            title={t.title}
            allow="fullscreen"
            className="absolute inset-0 w-full h-full block"
            style={{ border: 'none' }}
          />
        ) : (
          <div
            className="absolute inset-0 flex items-center justify-center px-6"
            style={{ background: 'radial-gradient(ellipse at 50% 40%, #1a1d22 0%, #0E0F11 60%, #08090a 100%)' }}
          >
            <div className="max-w-[560px] text-center">
              {!webgl ? (
                <p className="text-sm leading-relaxed text-[#ECEDEE]">{t.noWebgl}</p>
              ) : !DATA_BASE ? (
                <p className="text-sm leading-relaxed text-[#ECEDEE]">{t.noData}</p>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setSrc(NG_CLIENT + stateHash(preset, lang as Lang))}
                    className="inline-flex items-center gap-2 bg-[#D6FF4F] text-[#0E0F11] px-6 py-3 rounded-full text-xs font-semibold uppercase tracking-wider hover:bg-[#e4ff85] transition-colors"
                  >
                    <Play size={15} strokeWidth={2.2} /> {t.load}
                  </button>
                  <p className="text-xs mt-4 text-[#A1A1A6]">{t.loadNote}</p>
                  {narrow && <p className="text-xs mt-2 text-[#FFD700]">{t.narrow}</p>}
                  <p className="text-[11px] leading-relaxed mt-6 text-[#7C7E85]">{t.controls}</p>
                </>
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="shrink-0 border-t border-[#23252B] px-4 md:px-6 py-1.5 text-[10px] leading-snug text-[#7C7E85]">
        {t.credit}
      </footer>
    </div>
  );
}
