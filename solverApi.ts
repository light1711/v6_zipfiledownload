import type { SolverModule } from './loadSolver';
import { loadSolver } from './loadSolver';
import type { BoundarySegment, GeometryParams } from '../geometry/GeometryGenerator';

const MU0 = 4.0 * Math.PI * 1e-7;
const SIGMA_CU = 5.8e7;

export type RoughnessModel = 'hammerstad' | 'huray';

export interface Complex {
  re: number;
  im: number;
}

export interface FilamentDump {
  signal: Array<{ cx: number; cy: number; w: number; h: number }>;
  reference: Array<{ cx: number; cy: number; w: number; h: number }>;
  dielectrics: Array<{
    z_top: number;
    z_bottom: number;
    dk: number;
    tand: number;
    conductivity: number;
    label: string;
  }>;
  rho: number;
  total_width_m: number;
}

export interface FilamentResult {
  inductanceHPerM: number;
  resistanceOhmPerM: number;
  alphaDielectricNpPerM: number;
}

export interface FullSolvePayload {
  segments: BoundarySegment[];
  frequency: number;
  dkRef: number;
  dfRef: number;
  refFreq: number;
  traceWidthM: number;
  traceSpacingM: number;
  traceThickM: number;
  lineLengthM: number;
  copperRoughnessM: number;
  roughnessModel?: number;
  portZ0: number;
  internalLHPerM?: number;
  extraDielectricAlphaNpPerM?: number;
}

export interface FullSolverOutput {
  engineMode: 'wasm-bem' | 'ts-analytical-fallback';
  isDifferential: boolean;
  z0Single: number;
  zOdd: number;
  zEven: number;
  zDiff: number;
  zComm: number;
  erEffOdd: number;
  erEffEven: number;
  delayOddPsPerMm: number;
  delayEvenPsPerMm: number;
  singleLossDbPerCm: number;
  diffLossDbPerCm: number;
  commLossDbPerCm: number;
  alphaConductorNpPerM: number;
  alphaConductorSmoothNpPerM: number;
  alphaDielectricNpPerM: number;
  rOhmPerM: number;
  lHPerM: number;
  gSPerM: number;
  cFPerM: number;
  s11: Complex;
  s21: Complex;
  sdd11: Complex;
  sdd21: Complex;
  scc11: Complex;
  scc21: Complex;
}

export function computeRoughnessFactor(
  roughnessM: number,
  skinDepthM: number,
  model: RoughnessModel
): number {
  if (roughnessM <= 0 || skinDepthM <= 0) return 1.0;
  if (model === 'huray') {
    const rSphere = roughnessM / 16.73;
    const aTile = 4 * rSphere * rSphere;
    const x = rSphere / skinDepthM;
    const num = 14 * 3 * Math.PI * rSphere * rSphere;
    const den = aTile * (1 + 1 / x + 1 / (2 * x * x));
    return 1 + num / Math.max(den, 1e-24);
  }
  const ratio = roughnessM / skinDepthM;
  return 1 + (2 / Math.PI) * Math.atan(1.4 * ratio * ratio);
}

async function withDump<T>(
  dump: FilamentDump,
  freqHz: number,
  fn: (m: SolverModule, ptr: number, freq: number) => T
): Promise<T> {
  const m = await loadSolver();
  const json = JSON.stringify(dump);
  const bytes = m.lengthBytesUTF8(json) + 1;
  const ptr = m._malloc(bytes);
  try {
    m.stringToUTF8(json, ptr, bytes);
    return fn(m, ptr, freqHz);
  } finally {
    m._free(ptr);
  }
}

export async function solveFilamentSubGhz(
  dump: FilamentDump,
  freqHz: number
): Promise<FilamentResult> {
  return withDump(dump, freqHz, (m, ptr, freq) => {
    const lPtr = m.ccall(
      'filament_internal_inductance',
      'pointer',
      ['pointer', 'number'],
      [ptr, freq]
    ) as number;
    const jsonStr = m.UTF8ToString(lPtr);
    m._free(lPtr);
    const parsed = JSON.parse(jsonStr) as { L: number; R: number };

    const alphaD = m.ccall(
      'filament_dielectric_loss',
      'number',
      ['pointer', 'number'],
      [ptr, freq]
    ) as number;

    return {
      inductanceHPerM: parsed.L,
      resistanceOhmPerM: parsed.R,
      alphaDielectricNpPerM: alphaD,
    };
  });
}

export async function solveBemWasm(payload: FullSolvePayload): Promise<FullSolverOutput> {
  const m = await loadSolver();
  const jsonPayload = JSON.stringify(payload);
  const bytes = m.lengthBytesUTF8(jsonPayload) + 1;
  const ptr = m._malloc(bytes);
  try {
    m.stringToUTF8(jsonPayload, ptr, bytes);
    const outPtr = m.ccall('solve_json', 'pointer', ['pointer'], [ptr]) as number;
    const outStr = m.UTF8ToString(outPtr);
    m._free(outPtr);
    const parsed = JSON.parse(outStr) as Omit<FullSolverOutput, 'engineMode'> & { error?: string };
    if (parsed.error) throw new Error(parsed.error);
    return { ...parsed, engineMode: 'wasm-bem' };
  } finally {
    m._free(ptr);
  }
}

const cAdd = (a: Complex, b: Complex): Complex => ({ re: a.re + b.re, im: a.im + b.im });
const cSub = (a: Complex, b: Complex): Complex => ({ re: a.re - b.re, im: a.im - b.im });
const cMul = (a: Complex, b: Complex): Complex => ({
  re: a.re * b.re - a.im * b.im,
  im: a.re * b.im + a.im * b.re,
});
const cDiv = (a: Complex, b: Complex): Complex => {
  const d = b.re * b.re + b.im * b.im || 1e-30;
  return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
};
const cSqrt = (z: Complex): Complex => {
  const r = Math.hypot(z.re, z.im);
  const re = Math.sqrt(Math.max(0, 0.5 * (r + z.re)));
  const im = Math.sign(z.im || 1) * Math.sqrt(Math.max(0, 0.5 * (r - z.re)));
  return { re, im };
};
const cCosh = (z: Complex): Complex => ({
  re: Math.cosh(z.re) * Math.cos(z.im),
  im: Math.sinh(z.re) * Math.sin(z.im),
});
const cSinh = (z: Complex): Complex => ({
  re: Math.sinh(z.re) * Math.cos(z.im),
  im: Math.cosh(z.re) * Math.sin(z.im),
});

function evalModalS(
  R: number,
  L: number,
  G: number,
  C: number,
  freq: number,
  lengthM: number,
  portZ0: number
) {
  const omega = 2 * Math.PI * freq;
  const zSeries: Complex = { re: R, im: omega * L };
  const yShunt: Complex = { re: G, im: omega * C };
  const z0 = cSqrt(cDiv(zSeries, yShunt));
  const gamma = cSqrt(cMul(zSeries, yShunt));

  const gl: Complex = { re: gamma.re * lengthM, im: gamma.im * lengthM };
  const ch = cCosh(gl);
  const sh = cSinh(gl);
  const zr: Complex = { re: portZ0, im: 0 };
  const zTerm = cAdd(cDiv(z0, zr), cDiv(zr, z0));
  const denom = cAdd({ re: 2 * ch.re, im: 2 * ch.im }, cMul(zTerm, sh));
  const s11 = cDiv(cMul(cSub(cDiv(z0, zr), cDiv(zr, z0)), sh), denom);
  const s21 = cDiv({ re: 2, im: 0 }, denom);

  const zMag = Math.max(z0.re, 1);
  const alphaC = R / (2 * zMag);
  const alphaD = 0.5 * G * zMag;
  const lossDbPerCm = -20 * Math.log10(Math.exp(-gamma.re * 0.01));
  return { z0: z0.re, s11, s21, lossDbPerCm, alphaC, alphaD };
}

export function solveAnalyticalFallback(
  params: GeometryParams,
  freqHz: number,
  lineLengthM: number,
  copperRoughnessM: number,
  portZ0 = 50,
  roughnessModel: RoughnessModel = 'hammerstad'
): FullSolverOutput {
  const f = Math.max(freqHz, 1e5);
  const omega = 2 * Math.PI * f;
  const wAvg = Math.max(5, params.traceWidthBottom - params.traceThickness * params.etchFactor);
  const t = Math.max(1, params.traceThickness);
  const h = Math.max(10, params.substrateHeight);
  const s = Math.max(5, params.traceSpacing);
  const er = params.substrateEr;
  const tanD = params.substrateTanD;

  const isDiff =
    params.structure === 'diff_microstrip' ||
    params.structure === 'diff_stripline' ||
    params.structure === 'diff_cpwg';
  const isStripline =
    params.structure === 'stripline' || params.structure === 'diff_stripline';

  const wEff = wAvg + (t / Math.PI) * Math.log((4 * Math.E) / Math.hypot(t / h, 1 / Math.PI));

  let z0Single = 50;
  let erEff = er;

  if (isStripline) {
    const h2 = Math.max(10, params.upperHeight || h);
    const b = h + h2 + t;
    const x = wEff / (b - t);
    const cf = (2 / Math.PI) * Math.log(1 / (1 - t / b) + 1);
    z0Single = Math.max(12, Math.min(180, (94.15 / Math.sqrt(er)) / (x / (1 - t / b) + cf)));
    erEff = er;
  } else {
    const u = wEff / h;
    const a =
      1 +
      (1 / 49) * Math.log((Math.pow(u, 4) + Math.pow(u / 52, 2)) / (Math.pow(u, 4) + 0.432)) +
      (1 / 18.7) * Math.log(1 + Math.pow(u / 18.1, 3));
    const b = 0.564 * Math.pow((er - 0.9) / (er + 3), 0.053);
    erEff = (er + 1) / 2 + ((er - 1) / 2) * Math.pow(1 + 10 / u, -a * b);

    if (params.smThickness > 0) {
      const smFill = Math.min(0.25, (params.smThickness / h) * 0.65);
      erEff += smFill * (params.smEr - 1) * 0.35;
    }
    if (params.structure === 'cpwg' || params.structure === 'diff_cpwg') {
      const gFactor = Math.exp(-params.coplanarGap / h);
      erEff *= 1 - 0.04 * gFactor;
    }

    const fu = 6 + (2 * Math.PI - 6) * Math.exp(-Math.pow(30.666 / u, 0.7528));
    z0Single = (60 / Math.sqrt(erEff)) * Math.log(fu / u + Math.sqrt(1 + Math.pow(2 / u, 2)));

    if (params.structure === 'cpwg' || params.structure === 'diff_cpwg') {
      const gFactor = Math.exp(-1.1 * (params.coplanarGap / h));
      z0Single *= 1 - 0.22 * gFactor;
    }
  }

  const coup = isDiff
    ? isStripline
      ? Math.exp(-Math.PI * (s / (h + (params.upperHeight || h) + t)))
      : 0.48 * Math.exp(-0.96 * (s / h))
    : 0;

  const zOdd = isDiff ? z0Single * (1 - coup) : z0Single;
  const zEven = isDiff ? z0Single * (1 + coup) : z0Single;
  const erEffOdd = isDiff ? erEff * (1 - 0.06 * coup) : erEff;
  const erEffEven = isDiff ? erEff * (1 + 0.05 * coup) : erEff;

  const c0 = 2.99792458e8;
  const L_odd = (zOdd * Math.sqrt(erEffOdd)) / c0;
  const C_odd = Math.sqrt(erEffOdd) / (zOdd * c0);
  const L_even = (zEven * Math.sqrt(erEffEven)) / c0;
  const C_even = Math.sqrt(erEffEven) / (zEven * c0);
  const L_s = (z0Single * Math.sqrt(erEff)) / c0;
  const C_s = Math.sqrt(erEff) / (z0Single * c0);

  const skinDepth = Math.sqrt(2 / (omega * MU0 * SIGMA_CU));
  const wM = wAvg * 1e-6;
  const tM = t * 1e-6;
  const rDc = 1 / (SIGMA_CU * wM * tM);
  const rSkin = 1 / (SIGMA_CU * skinDepth * 2 * (wM + tM));
  const kRough = computeRoughnessFactor(copperRoughnessM, skinDepth, roughnessModel);
  const R_base = Math.hypot(rDc, rSkin) * kRough;

  const qOdd = isStripline ? 1.0 : Math.max(0, Math.min(1, (erEffOdd - 1) / (er - 1)));
  const qEven = isStripline ? 1.0 : Math.max(0, Math.min(1, (erEffEven - 1) / (er - 1)));
  const G_odd = omega * C_odd * qOdd * (er / erEffOdd) * tanD;
  const G_even = omega * C_even * qEven * (er / erEffEven) * tanD;
  const G_s = omega * C_s * qEven * (er / erEff) * tanD;

  const R_odd = R_base * (1 + 0.12 * coup);
  const oddM = evalModalS(R_odd, L_odd, G_odd, C_odd, f, lineLengthM, portZ0);
  const evenM = evalModalS(R_base * (1 - 0.04 * coup), L_even, G_even, C_even, f, lineLengthM, portZ0);
  const sngM = evalModalS(R_base, L_s, G_s, C_s, f, lineLengthM, portZ0);

  return {
    engineMode: 'ts-analytical-fallback',
    isDifferential: isDiff,
    z0Single: sngM.z0,
    zOdd: oddM.z0,
    zEven: evenM.z0,
    zDiff: 2 * oddM.z0,
    zComm: 0.5 * evenM.z0,
    erEffOdd,
    erEffEven,
    delayOddPsPerMm: (Math.sqrt(L_odd * C_odd) * 1e12) / 1000,
    delayEvenPsPerMm: (Math.sqrt(L_even * C_even) * 1e12) / 1000,
    singleLossDbPerCm: sngM.lossDbPerCm,
    diffLossDbPerCm: oddM.lossDbPerCm,
    commLossDbPerCm: evenM.lossDbPerCm,
    alphaConductorNpPerM: oddM.alphaC,
    alphaConductorSmoothNpPerM: oddM.alphaC / Math.max(kRough, 1),
    alphaDielectricNpPerM: oddM.alphaD,
    rOhmPerM: isDiff ? R_odd : R_base,
    lHPerM: isDiff ? L_odd : L_s,
    gSPerM: isDiff ? G_odd : G_s,
    cFPerM: isDiff ? C_odd : C_s,
    s11: sngM.s11,
    s21: sngM.s21,
    sdd11: oddM.s11,
    sdd21: oddM.s21,
    scc11: evenM.s11,
    scc21: evenM.s21,
  };
}
