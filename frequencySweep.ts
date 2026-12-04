import { GeometryGenerator, GeometryParams } from '../geometry/GeometryGenerator';
import {
  Complex,
  FullSolverOutput,
  RoughnessModel,
  solveAnalyticalFallback,
  solveBemWasm,
  solveFilamentSubGhz,
} from '../wasm/solverApi';

export interface SweepPoint {
  freqHz: number;
  freqGhz: number;
  z0Single: number;
  zDiff: number;
  zOdd: number;
  zEven: number;
  s21Db: number;
  s11Db: number;
  sdd21Db: number;
  sdd11Db: number;
  scc21Db: number;
  lossDbPerCm: number;
  alphaConductorDbPerCm: number;
  alphaConductorSmoothDbPerCm: number;
  alphaDielectricDbPerCm: number;
  raw: FullSolverOutput;
}

export interface SweepOptions {
  params: GeometryParams;
  refFreqHz: number;
  lineLengthMeters: number;
  copperRoughnessMicrons: number;
  roughnessModel?: RoughnessModel;
  portZ0?: number;
  fStartHz: number;
  fStopHz: number;
  numPoints: number;
}

const NP_TO_DB = 8.685889638;
const magDb = (c: Complex): number => 20 * Math.log10(Math.max(1e-12, Math.hypot(c.re, c.im)));

export async function evaluateSinglePoint(
  params: GeometryParams,
  freqHz: number,
  refFreqHz: number,
  lineLengthMeters: number,
  copperRoughnessMicrons: number,
  portZ0 = 50,
  roughnessModel: RoughnessModel = 'hammerstad'
): Promise<FullSolverOutput> {
  const geom = GeometryGenerator.generate(params);
  try {
    let internalL = 0;
    let extraAlphaD = 0;
    if (freqHz < 1e9) {
      const fil = await solveFilamentSubGhz(geom.filamentDump, freqHz);
      internalL = fil.inductanceHPerM;
      extraAlphaD = fil.alphaDielectricNpPerM;
    }

    return await solveBemWasm({
      segments: geom.segments,
      frequency: freqHz,
      dkRef: params.substrateEr,
      dfRef: params.substrateTanD,
      refFreq: refFreqHz,
      traceWidthM: params.traceWidthBottom * 1e-6,
      traceSpacingM: params.traceSpacing * 1e-6,
      traceThickM: params.traceThickness * 1e-6,
      lineLengthM: lineLengthMeters,
      copperRoughnessM: copperRoughnessMicrons * 1e-6,
      roughnessModel: roughnessModel === 'huray' ? 1 : 0,
      portZ0,
      internalLHPerM: internalL,
      extraDielectricAlphaNpPerM: extraAlphaD,
    });
  } catch {
    return solveAnalyticalFallback(
      params,
      freqHz,
      lineLengthMeters,
      copperRoughnessMicrons * 1e-6,
      portZ0,
      roughnessModel
    );
  }
}

export async function runFrequencySweep(opts: SweepOptions): Promise<SweepPoint[]> {
  const nPts = Math.max(2, opts.numPoints);
  const step = (opts.fStopHz - opts.fStartHz) / (nPts - 1);
  const portZ0 = opts.portZ0 ?? 50;
  const model = opts.roughnessModel ?? 'hammerstad';
  const points: SweepPoint[] = [];

  for (let i = 0; i < nPts; i++) {
    const freqHz = opts.fStartHz + i * step;
    const raw = await evaluateSinglePoint(
      opts.params,
      freqHz,
      opts.refFreqHz,
      opts.lineLengthMeters,
      opts.copperRoughnessMicrons,
      portZ0,
      model
    );

    points.push({
      freqHz,
      freqGhz: freqHz / 1e9,
      z0Single: raw.z0Single,
      zDiff: raw.zDiff,
      zOdd: raw.zOdd,
      zEven: raw.zEven,
      s21Db: magDb(raw.s21),
      s11Db: magDb(raw.s11),
      sdd21Db: magDb(raw.sdd21),
      sdd11Db: magDb(raw.sdd11),
      scc21Db: magDb(raw.scc21),
      lossDbPerCm: raw.isDifferential ? raw.diffLossDbPerCm : raw.singleLossDbPerCm,
      alphaConductorDbPerCm: raw.alphaConductorNpPerM * 0.01 * NP_TO_DB,
      alphaConductorSmoothDbPerCm: raw.alphaConductorSmoothNpPerM * 0.01 * NP_TO_DB,
      alphaDielectricDbPerCm: raw.alphaDielectricNpPerM * 0.01 * NP_TO_DB,
      raw,
    });
  }
  return points;
}
