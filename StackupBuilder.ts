import { getMaterialById, MaterialEntry } from './materials';

export interface StackupLayer {
  id: string;
  label: string;
  materialId: string | null;
  thickness_mm: number;
  dk: number;
  tand: number;
  conductivity_S_per_m: number;
  isCopper: boolean;
  zTop_mm: number;
  zBottom_mm: number;
}

export interface Stackup {
  layers: StackupLayer[];
  totalThickness_mm: number;
  effectiveDk: number;
  effectiveTanD: number;
  fabricationNotes: string[];
}

export interface LayerSpec {
  materialId?: string | null;
  thickness_mm?: number;
}

export interface BuildOptions {
  maskThickness_mm?: number;
  includeMask?: boolean;
  copperThickness_mm?: number;
}

export function buildStackup(specs: LayerSpec[], opts: BuildOptions = {}): Stackup {
  const copper_t = opts.copperThickness_mm ?? 0.035;
  const mask_t = opts.maskThickness_mm ?? 0.025;
  const layers: StackupLayer[] = [];
  const notes: string[] = [];

  const push = (mat: MaterialEntry | null, thickness_mm: number, isCopper: boolean) => {
    const id = `layer-${layers.length}`;
    layers.push({
      id,
      label: mat ? mat.name : 'Copper',
      materialId: mat ? mat.id : null,
      thickness_mm,
      dk: mat ? mat.dk : 1.0,
      tand: mat ? mat.tand : 0.0,
      conductivity_S_per_m: mat?.conductivity_S_per_m ?? (isCopper ? 5.8e7 : 0),
      isCopper,
      zTop_mm: 0,
      zBottom_mm: 0,
    });
  };

  for (const spec of specs) {
    if (spec.materialId === null || spec.materialId === undefined) {
      push(null, spec.thickness_mm ?? copper_t, true);
    } else {
      const mat = getMaterialById(spec.materialId);
      if (!mat) {
        notes.push(`Unknown material ${spec.materialId} — defaulted to FR-4 class.`);
        push(
          {
            id: 'fallback-fr4',
            name: 'Unknown→FR4',
            dk: 4.4,
            tand: 0.02,
            class: 'FR4',
            vendor_class: 'Generic',
            type: 'core',
            thickness_mm: [0.1],
          },
          spec.thickness_mm ?? 0.2,
          false
        );
      } else {
        push(mat, spec.thickness_mm ?? mat.thickness_mm[0] ?? 0.2, false);
      }
    }
  }

  if (opts.includeMask) {
    const mask = getMaterialById('mask-generic');
    if (mask) {
      push(mask, mask_t, false);
      notes.push('Top solder mask included.');
    }
  }

  let z = 0;
  for (let i = 0; i < layers.length; i++) {
    layers[i].zBottom_mm = z;
    z += layers[i].thickness_mm;
    layers[i].zTop_mm = z;
  }

  let totalDielectricThick = 0;
  let invDkSum = 0;
  let weightedTanD = 0;
  for (const l of layers) {
    if (!l.isCopper && l.thickness_mm > 0) {
      totalDielectricThick += l.thickness_mm;
      invDkSum += l.thickness_mm / l.dk;
      weightedTanD += l.thickness_mm * l.tand;
    }
  }

  const effectiveDk = invDkSum > 0 ? totalDielectricThick / invDkSum : 4.2;
  const effectiveTanD = totalDielectricThick > 0 ? weightedTanD / totalDielectricThick : 0.02;

  return {
    layers,
    totalThickness_mm: z,
    effectiveDk,
    effectiveTanD,
    fabricationNotes: notes,
  };
}
