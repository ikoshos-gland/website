// Neuroglancer viewer state for /thesis/viewer.
//
// The state is passed to the self-hosted client (public/ng/viewer.html) in the
// URL fragment: "#!" + encodeURIComponent(JSON). Building it here rather than
// loading a remote JSON keeps one DATA_BASE constant, lets layer names follow
// the site language, and avoids Neuroglancer's absolute-URL rule for remote
// state files.
import { PRESETS } from './presets';

export type Lang = 'en' | 'tr' | 'de';
export type PresetId = 'overview' | 'reference' | 'split' | 'giants';

// Published data: Azure Blob Storage, anonymous read, CORS enabled.
// Layout under the base: raw/, gt/, seg070/ (Neuroglancer precomputed).
// If this is ever empty the page says so instead of loading.
const PROD_DATA_BASE = 'https://mertoshidata.blob.core.windows.net/ngdata/liconn-test/v1';

// Local testing: VITE_NG_DATA_URL=http://localhost:9000 in .env.local together
// with `python scripts/serve_ng_local.py`.
export const DATA_BASE: string = (
  (import.meta.env.VITE_NG_DATA_URL as string | undefined) || PROD_DATA_BASE
).replace(/\/+$/, '');

export const NG_CLIENT = '/ng/viewer.html';

export const LAYER_NAMES: Record<Lang, { raw: string; gt: string; seg: string }> = {
  en: { raw: 'raw image', gt: 'reference (LICONN)', seg: 'AcRLSD prediction' },
  tr: { raw: 'ham görüntü', gt: 'referans (LICONN)', seg: 'AcRLSD tahmini' },
  de: { raw: 'Rohbild', gt: 'Referenz (LICONN)', seg: 'AcRLSD-Vorhersage' },
};

const [RX, RY, RZ] = PRESETS.resolution_xyz_nm;

interface View {
  position: readonly number[];
  projectionScale: number;
  crossSectionScale: number;
  gt: readonly string[];
  seg: readonly string[];
  gtVisible: boolean;
  segVisible: boolean;
}

function view(preset: PresetId): View {
  const base = {
    position: PRESETS.center_xyz,
    projectionScale: 850,
    crossSectionScale: 1.6,
    gt: PRESETS.top_gt,
    seg: PRESETS.top_seg070,
  };
  const split = PRESETS.split_example;
  switch (preset) {
    case 'reference':
      return { ...base, gtVisible: true, segVisible: false };
    case 'giants':
      return { ...base, gt: PRESETS.giant_gt, gtVisible: true, segVisible: false };
    case 'split':
      if (split) {
        return {
          position: split.position_xyz,
          projectionScale: 1000,
          crossSectionScale: 0.6,
          gt: [split.gt],
          seg: split.pieces,
          gtVisible: false,
          segVisible: true,
        };
      }
      return { ...base, gtVisible: false, segVisible: true };
    default:
      return { ...base, gtVisible: false, segVisible: true };
  }
}

// Always keep the segment lists bounded: an empty list draws nothing and
// thousands of ids stall the 3D panel (seen in the local Python viewer too).
export function buildState(preset: PresetId, lang: Lang) {
  const names = LAYER_NAMES[lang] ?? LAYER_NAMES.en;
  const v = view(preset);
  const src = (layer: string) => `precomputed://${DATA_BASE}/${layer}`;
  return {
    dimensions: { x: [RX * 1e-9, 'm'], y: [RY * 1e-9, 'm'], z: [RZ * 1e-9, 'm'] },
    position: v.position.map((p) => p + 0.5),
    crossSectionScale: v.crossSectionScale,
    projectionScale: v.projectionScale,
    projectionOrientation: [0.28, 0.2, 0.06, 0.94],
    layers: [
      { type: 'image', source: src('raw'), tab: 'source', name: names.raw },
      {
        type: 'segmentation', source: src('gt'), tab: 'segments',
        segments: [...v.gt], visible: v.gtVisible, name: names.gt,
      },
      {
        type: 'segmentation', source: src('seg070'), tab: 'segments',
        segments: [...v.seg], visible: v.segVisible, name: names.seg,
      },
    ],
    showSlices: false,
    selectedLayer: { visible: false, layer: names.seg },
    layout: '4panel',
  };
}

export function stateHash(preset: PresetId, lang: Lang): string {
  return '#!' + encodeURIComponent(JSON.stringify(buildState(preset, lang)));
}
