import raw from './materials.json';

export interface MaterialEntry {
  id: string;
  name: string;
  dk: number;
  tand: number;
  refFreq?: number;
  class: string;
  vendor_class: string;
  type: 'core' | 'prepreg' | 'mask' | 'copper';
  thickness_mm: number[];
  conductivity_S_per_m?: number;
}

interface RawFamily {
  manufacturers: string[];
  description: string;
  entries: MaterialEntry[];
}

interface RawMaterials {
  version: string;
  note: string;
  families: Record<string, RawFamily>;
}

const data = raw as unknown as RawMaterials;

export function getAllMaterials(): MaterialEntry[] {
  return Object.values(data.families).flatMap((f) => f.entries);
}

export function getDielectricMaterials(): MaterialEntry[] {
  return getAllMaterials().filter((m) => m.type === 'core' || m.type === 'prepreg');
}

export function getMaterialById(id: string): MaterialEntry | undefined {
  return getAllMaterials().find((m) => m.id === id);
}

export function listFamilies(): string[] {
  return Object.keys(data.families);
}

export function getFamilies(): Record<string, RawFamily> {
  return data.families;
}
