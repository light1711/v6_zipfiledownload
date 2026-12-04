export type LengthUnit = 'um' | 'mil' | 'mm';

const UM_PER_UNIT: Record<LengthUnit, number> = {
  um: 1,
  mil: 25.4,
  mm: 1000,
};

export function fromMicrons(um: number, unit: LengthUnit): number {
  return um / UM_PER_UNIT[unit];
}

export function toMicrons(val: number, unit: LengthUnit): number {
  return val * UM_PER_UNIT[unit];
}

export function formatLength(um: number, unit: LengthUnit): string {
  const v = fromMicrons(um, unit);
  const decimals = unit === 'um' ? 1 : unit === 'mil' ? 2 : 3;
  return `${v.toFixed(decimals)} ${unit === 'um' ? 'µm' : unit}`;
}

export function unitLabel(unit: LengthUnit): string {
  return unit === 'um' ? 'µm' : unit;
}
