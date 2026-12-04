import type { FilamentDump } from '../wasm/solverApi';

export type TransmissionLineType =
  | 'microstrip'
  | 'diff_microstrip'
  | 'stripline'
  | 'diff_stripline'
  | 'cpwg'
  | 'diff_cpwg';

export interface BoundarySegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  type: number;
  conductorId: number;
  erInside: number;
  erOutside: number;
}

export interface GeometryParams {
  structure: TransmissionLineType;
  traceWidthBottom: number;
  traceSpacing: number;
  coplanarGap: number;
  traceThickness: number;
  etchFactor: number;
  substrateHeight: number;
  upperHeight: number;
  substrateEr: number;
  upperEr: number;
  substrateTanD: number;
  smThickness: number;
  smEr: number;
  segmentsPerEdge?: number;
}

export interface SvgPolygon {
  role: 'ground' | 'dielectric' | 'upper_dielectric' | 'soldermask' | 'signal' | 'coplanar_ground';
  points: Array<{ x: number; y: number }>;
  label?: string;
}

export interface GeneratedGeometry {
  segments: BoundarySegment[];
  filamentDump: FilamentDump;
  svgPolygons: SvgPolygon[];
  viewBox: { minX: number; minY: number; width: number; height: number };
  topWidthMicrons: number;
  isDifferential: boolean;
}

export class GeometryGenerator {
  static generate(p: GeometryParams): GeneratedGeometry {
    const isDiff =
      p.structure === 'diff_microstrip' ||
      p.structure === 'diff_stripline' ||
      p.structure === 'diff_cpwg';

    const wBot = Math.max(5, p.traceWidthBottom);
    const wTop = Math.max(wBot * 0.15, wBot - 2 * p.traceThickness * p.etchFactor);

    switch (p.structure) {
      case 'microstrip':
        return this.buildMicrostrip(p, false, wBot, wTop);
      case 'diff_microstrip':
        return this.buildMicrostrip(p, true, wBot, wTop);
      case 'stripline':
        return this.buildStripline(p, false, wBot, wTop);
      case 'diff_stripline':
        return this.buildStripline(p, true, wBot, wTop);
      case 'cpwg':
        return this.buildCpwg(p, false, wBot, wTop);
      case 'diff_cpwg':
        return this.buildCpwg(p, true, wBot, wTop);
      default:
        return this.buildMicrostrip(p, isDiff, wBot, wTop);
    }
  }

  private static buildMicrostrip(
    p: GeometryParams,
    isDiff: boolean,
    wBot: number,
    wTop: number
  ): GeneratedGeometry {
    const nSeg = p.segmentsPerEdge ?? 18;
    const segments: BoundarySegment[] = [];
    const svgPolygons: SvgPolygon[] = [];

    const yBase = p.substrateHeight;
    const yTop = p.substrateHeight + p.traceThickness;
    const etchInset = (wBot - wTop) / 2;
    const topMediumEr = p.smThickness > 0 ? p.smEr : 1.0;

    const spanX = isDiff ? 2 * wBot + p.traceSpacing : wBot;
    const halfDomain = 6 * Math.max(spanX, p.substrateHeight);
    const visHalfX = Math.max(spanX * 1.6, p.substrateHeight * 2.2);

    svgPolygons.push(
      {
        role: 'ground',
        points: [
          { x: -visHalfX, y: -25 },
          { x: visHalfX, y: -25 },
          { x: visHalfX, y: 0 },
          { x: -visHalfX, y: 0 },
        ],
        label: 'GND Reference',
      },
      {
        role: 'dielectric',
        points: [
          { x: -visHalfX, y: 0 },
          { x: visHalfX, y: 0 },
          { x: visHalfX, y: yBase },
          { x: -visHalfX, y: yBase },
        ],
        label: `Dielectric (Dk=${p.substrateEr.toFixed(2)})`,
      }
    );

    if (!isDiff) {
      const xBL = -wBot / 2;
      const xBR = wBot / 2;
      const xTR = wTop / 2;
      const xTL = -wTop / 2;

      this.addTracePolygon(segments, xBL, xBR, xTR, xTL, yBase, yTop, nSeg, 0, p.substrateEr, topMediumEr);
      svgPolygons.push({
        role: 'signal',
        points: [
          { x: xBL, y: yBase },
          { x: xBR, y: yBase },
          { x: xTR, y: yTop },
          { x: xTL, y: yTop },
        ],
        label: 'Signal',
      });

      this.addSubdividedEdge(segments, -halfDomain, yBase, xBL, yBase, nSeg * 2, 1, -1, p.substrateEr, topMediumEr);
      this.addSubdividedEdge(segments, xBR, yBase, halfDomain, yBase, nSeg * 2, 1, -1, p.substrateEr, topMediumEr);

      if (p.smThickness > 0) {
        const pad = p.smThickness;
        const ySmSub = yBase + pad;
        const ySmTop = yTop + pad;
        this.addSubdividedEdge(segments, -halfDomain, ySmSub, xBL - pad, ySmSub, nSeg * 2, 1, -1, p.smEr, 1.0);
        this.addSubdividedEdge(segments, xBL - pad, ySmSub, xTL - pad, ySmTop, 6, 1, -1, p.smEr, 1.0);
        this.addSubdividedEdge(segments, xTL - pad, ySmTop, xTR + pad, ySmTop, nSeg, 1, -1, p.smEr, 1.0);
        this.addSubdividedEdge(segments, xTR + pad, ySmTop, xBR + pad, ySmSub, 6, 1, -1, p.smEr, 1.0);
        this.addSubdividedEdge(segments, xBR + pad, ySmSub, halfDomain, ySmSub, nSeg * 2, 1, -1, p.smEr, 1.0);

        svgPolygons.push({
          role: 'soldermask',
          points: [
            { x: -visHalfX, y: yBase },
            { x: visHalfX, y: yBase },
            { x: visHalfX, y: ySmSub },
            { x: xBR + pad, y: ySmSub },
            { x: xTR + pad, y: ySmTop },
            { x: xTL - pad, y: ySmTop },
            { x: xBL - pad, y: ySmSub },
            { x: -visHalfX, y: ySmSub },
          ],
          label: `Solder Mask (Dk=${p.smEr.toFixed(2)})`,
        });
      }
    } else {
      const halfGap = p.traceSpacing / 2;
      const lBL = -halfGap - wBot;
      const lBR = -halfGap;
      const lTR = -halfGap - etchInset;
      const lTL = -halfGap - wBot + etchInset;

      const rBL = halfGap;
      const rBR = halfGap + wBot;
      const rTR = halfGap + wBot - etchInset;
      const rTL = halfGap + etchInset;

      this.addTracePolygon(segments, lBL, lBR, lTR, lTL, yBase, yTop, nSeg, 0, p.substrateEr, topMediumEr);
      this.addTracePolygon(segments, rBL, rBR, rTR, rTL, yBase, yTop, nSeg, 1, p.substrateEr, topMediumEr);

      svgPolygons.push(
        {
          role: 'signal',
          points: [
            { x: lBL, y: yBase },
            { x: lBR, y: yBase },
            { x: lTR, y: yTop },
            { x: lTL, y: yTop },
          ],
          label: 'Trace +',
        },
        {
          role: 'signal',
          points: [
            { x: rBL, y: yBase },
            { x: rBR, y: yBase },
            { x: rTR, y: yTop },
            { x: rTL, y: yTop },
          ],
          label: 'Trace -',
        }
      );

      this.addSubdividedEdge(segments, -halfDomain, yBase, lBL, yBase, nSeg * 2, 1, -1, p.substrateEr, topMediumEr);
      this.addSubdividedEdge(segments, lBR, yBase, rBL, yBase, Math.max(8, nSeg), 1, -1, p.substrateEr, topMediumEr);
      this.addSubdividedEdge(segments, rBR, yBase, halfDomain, yBase, nSeg * 2, 1, -1, p.substrateEr, topMediumEr);

      if (p.smThickness > 0) {
        const pad = p.smThickness;
        const ySmSub = yBase + pad;
        const ySmTop = yTop + pad;
        const bridged = p.traceSpacing <= 2 * pad;

        this.addSubdividedEdge(segments, -halfDomain, ySmSub, lBL - pad, ySmSub, nSeg * 2, 1, -1, p.smEr, 1.0);
        this.addSubdividedEdge(segments, lBL - pad, ySmSub, lTL - pad, ySmTop, 6, 1, -1, p.smEr, 1.0);
        this.addSubdividedEdge(segments, lTL - pad, ySmTop, lTR + pad, ySmTop, nSeg, 1, -1, p.smEr, 1.0);

        if (!bridged) {
          this.addSubdividedEdge(segments, lTR + pad, ySmTop, lBR + pad, ySmSub, 6, 1, -1, p.smEr, 1.0);
          this.addSubdividedEdge(segments, lBR + pad, ySmSub, rBL - pad, ySmSub, Math.max(8, nSeg), 1, -1, p.smEr, 1.0);
          this.addSubdividedEdge(segments, rBL - pad, ySmSub, rTL - pad, ySmTop, 6, 1, -1, p.smEr, 1.0);
        } else {
          this.addSubdividedEdge(segments, lTR + pad, ySmTop, rTL - pad, ySmTop, Math.max(8, nSeg), 1, -1, p.smEr, 1.0);
        }

        this.addSubdividedEdge(segments, rTL - pad, ySmTop, rTR + pad, ySmTop, nSeg, 1, -1, p.smEr, 1.0);
        this.addSubdividedEdge(segments, rTR + pad, ySmTop, rBR + pad, ySmSub, 6, 1, -1, p.smEr, 1.0);
        this.addSubdividedEdge(segments, rBR + pad, ySmSub, halfDomain, ySmSub, nSeg * 2, 1, -1, p.smEr, 1.0);

        const smPts = bridged
          ? [
              { x: -visHalfX, y: yBase },
              { x: visHalfX, y: yBase },
              { x: visHalfX, y: ySmSub },
              { x: rBR + pad, y: ySmSub },
              { x: rTR + pad, y: ySmTop },
              { x: lTL - pad, y: ySmTop },
              { x: lBL - pad, y: ySmSub },
              { x: -visHalfX, y: ySmSub },
            ]
          : [
              { x: -visHalfX, y: yBase },
              { x: visHalfX, y: yBase },
              { x: visHalfX, y: ySmSub },
              { x: rBR + pad, y: ySmSub },
              { x: rTR + pad, y: ySmTop },
              { x: rTL - pad, y: ySmTop },
              { x: rBL - pad, y: ySmSub },
              { x: lBR + pad, y: ySmSub },
              { x: lTR + pad, y: ySmTop },
              { x: lTL - pad, y: ySmTop },
              { x: lBL - pad, y: ySmSub },
              { x: -visHalfX, y: ySmSub },
            ];

        svgPolygons.push({
          role: 'soldermask',
          points: smPts,
          label: `Solder Mask (Dk=${p.smEr.toFixed(2)})`,
        });
      }
    }

    const maxVisY = yTop + (p.smThickness > 0 ? p.smThickness : 0) + p.substrateHeight * 0.45;
    return {
      segments,
      filamentDump: this.buildFilamentDump(p, isDiff, wBot, wTop),
      svgPolygons,
      viewBox: {
        minX: -visHalfX,
        minY: -25,
        width: visHalfX * 2,
        height: maxVisY + 25,
      },
      topWidthMicrons: wTop,
      isDifferential: isDiff,
    };
  }

  private static buildStripline(
    p: GeometryParams,
    isDiff: boolean,
    wBot: number,
    wTop: number
  ): GeneratedGeometry {
    const nSeg = p.segmentsPerEdge ?? 18;
    const segments: BoundarySegment[] = [];
    const svgPolygons: SvgPolygon[] = [];

    const yBase = p.substrateHeight;
    const yTop = p.substrateHeight + p.traceThickness;
    const h2 = Math.max(20, p.upperHeight || p.substrateHeight);
    const yUpperGnd = yTop + h2;
    const upperEr = p.upperEr || p.substrateEr;
    const etchInset = (wBot - wTop) / 2;

    const spanX = isDiff ? 2 * wBot + p.traceSpacing : wBot;
    const halfDomain = 6 * Math.max(spanX, Math.max(p.substrateHeight, h2));
    const visHalfX = Math.max(spanX * 1.6, Math.max(p.substrateHeight, h2) * 2.0);

    svgPolygons.push(
      {
        role: 'ground',
        points: [
          { x: -visHalfX, y: -25 },
          { x: visHalfX, y: -25 },
          { x: visHalfX, y: 0 },
          { x: -visHalfX, y: 0 },
        ],
        label: 'Lower GND',
      },
      {
        role: 'dielectric',
        points: [
          { x: -visHalfX, y: 0 },
          { x: visHalfX, y: 0 },
          { x: visHalfX, y: yBase },
          { x: -visHalfX, y: yBase },
        ],
        label: `Core H1 (Dk=${p.substrateEr.toFixed(2)})`,
      },
      {
        role: 'upper_dielectric',
        points: [
          { x: -visHalfX, y: yBase },
          { x: visHalfX, y: yBase },
          { x: visHalfX, y: yUpperGnd },
          { x: -visHalfX, y: yUpperGnd },
        ],
        label: `Prepreg H2 (Dk=${upperEr.toFixed(2)})`,
      },
      {
        role: 'ground',
        points: [
          { x: -visHalfX, y: yUpperGnd },
          { x: visHalfX, y: yUpperGnd },
          { x: visHalfX, y: yUpperGnd + 25 },
          { x: -visHalfX, y: yUpperGnd + 25 },
        ],
        label: 'Upper GND',
      }
    );

    if (!isDiff) {
      const xBL = -wBot / 2;
      const xBR = wBot / 2;
      const xTR = wTop / 2;
      const xTL = -wTop / 2;

      this.addTracePolygon(segments, xBL, xBR, xTR, xTL, yBase, yTop, nSeg, 0, p.substrateEr, upperEr);
      svgPolygons.push({
        role: 'signal',
        points: [
          { x: xBL, y: yBase },
          { x: xBR, y: yBase },
          { x: xTR, y: yTop },
          { x: xTL, y: yTop },
        ],
        label: 'Signal',
      });

      this.addSubdividedEdge(segments, -halfDomain, yBase, xBL, yBase, nSeg * 2, 1, -1, p.substrateEr, upperEr);
      this.addSubdividedEdge(segments, xBR, yBase, halfDomain, yBase, nSeg * 2, 1, -1, p.substrateEr, upperEr);
    } else {
      const halfGap = p.traceSpacing / 2;
      const lBL = -halfGap - wBot;
      const lBR = -halfGap;
      const lTR = -halfGap - etchInset;
      const lTL = -halfGap - wBot + etchInset;
      const rBL = halfGap;
      const rBR = halfGap + wBot;
      const rTR = halfGap + wBot - etchInset;
      const rTL = halfGap + etchInset;

      this.addTracePolygon(segments, lBL, lBR, lTR, lTL, yBase, yTop, nSeg, 0, p.substrateEr, upperEr);
      this.addTracePolygon(segments, rBL, rBR, rTR, rTL, yBase, yTop, nSeg, 1, p.substrateEr, upperEr);

      svgPolygons.push(
        {
          role: 'signal',
          points: [
            { x: lBL, y: yBase },
            { x: lBR, y: yBase },
            { x: lTR, y: yTop },
            { x: lTL, y: yTop },
          ],
          label: 'Trace +',
        },
        {
          role: 'signal',
          points: [
            { x: rBL, y: yBase },
            { x: rBR, y: yBase },
            { x: rTR, y: yTop },
            { x: rTL, y: yTop },
          ],
          label: 'Trace -',
        }
      );

      this.addSubdividedEdge(segments, -halfDomain, yBase, lBL, yBase, nSeg * 2, 1, -1, p.substrateEr, upperEr);
      this.addSubdividedEdge(segments, lBR, yBase, rBL, yBase, Math.max(8, nSeg), 1, -1, p.substrateEr, upperEr);
      this.addSubdividedEdge(segments, rBR, yBase, halfDomain, yBase, nSeg * 2, 1, -1, p.substrateEr, upperEr);
    }

    this.addSubdividedEdge(segments, -halfDomain, yUpperGnd, halfDomain, yUpperGnd, nSeg * 4, 2, -1, upperEr, 1.0);

    return {
      segments,
      filamentDump: this.buildFilamentDump(p, isDiff, wBot, wTop),
      svgPolygons,
      viewBox: {
        minX: -visHalfX,
        minY: -25,
        width: visHalfX * 2,
        height: yUpperGnd + 50,
      },
      topWidthMicrons: wTop,
      isDifferential: isDiff,
    };
  }

  private static buildCpwg(
    p: GeometryParams,
    isDiff: boolean,
    wBot: number,
    wTop: number
  ): GeneratedGeometry {
    const base = this.buildMicrostrip(p, isDiff, wBot, wTop);
    const nSeg = p.segmentsPerEdge ?? 16;
    const gap = Math.max(15, p.coplanarGap || 150);
    const yBase = p.substrateHeight;
    const yTop = p.substrateHeight + p.traceThickness;
    const topMediumEr = p.smThickness > 0 ? p.smEr : 1.0;

    const spanX = isDiff ? 2 * wBot + p.traceSpacing : wBot;
    const innerEdge = spanX / 2 + gap;
    const gndWidth = Math.max(spanX * 2.5, p.substrateHeight * 3);
    const outerEdge = innerEdge + gndWidth;

    this.addGroundPolygon(base.segments, -outerEdge, -innerEdge, -innerEdge, -outerEdge, yBase, yTop, nSeg, p.substrateEr, topMediumEr);
    this.addGroundPolygon(base.segments, innerEdge, outerEdge, outerEdge, innerEdge, yBase, yTop, nSeg, p.substrateEr, topMediumEr);

    base.svgPolygons.push(
      {
        role: 'coplanar_ground',
        points: [
          { x: -base.viewBox.width / 2, y: yBase },
          { x: -innerEdge, y: yBase },
          { x: -innerEdge, y: yTop },
          { x: -base.viewBox.width / 2, y: yTop },
        ],
        label: 'CPW GND',
      },
      {
        role: 'coplanar_ground',
        points: [
          { x: innerEdge, y: yBase },
          { x: base.viewBox.width / 2, y: yBase },
          { x: base.viewBox.width / 2, y: yTop },
          { x: innerEdge, y: yTop },
        ],
        label: 'CPW GND',
      }
    );

    return base;
  }

  private static buildFilamentDump(
    p: GeometryParams,
    isDiff: boolean,
    wBot: number,
    wTop: number
  ): FilamentDump {
    const wAvgM = 0.5 * (wBot + wTop) * 1e-6;
    const tM = p.traceThickness * 1e-6;
    const hM = p.substrateHeight * 1e-6;
    const nx = 6;
    const ny = 3;
    const fw = wAvgM / nx;
    const fh = tM / ny;

    const signal: Array<{ cx: number; cy: number; w: number; h: number }> = [];
    const offsets = isDiff ? [-0.5 * (p.traceSpacing * 1e-6 + wAvgM), 0.5 * (p.traceSpacing * 1e-6 + wAvgM)] : [0];

    for (const x0 of offsets) {
      for (let ix = 0; ix < nx; ix++) {
        for (let iy = 0; iy < ny; iy++) {
          signal.push({
            cx: x0 - wAvgM / 2 + (ix + 0.5) * fw,
            cy: hM + (iy + 0.5) * fh,
            w: fw,
            h: fh,
          });
        }
      }
    }

    const reference: Array<{ cx: number; cy: number; w: number; h: number }> = [];
    const refSpan = Math.max(wAvgM * 6, hM * 4);
    const nRef = 16;
    const rw = refSpan / nRef;
    for (let i = 0; i < nRef; i++) {
      reference.push({
        cx: -refSpan / 2 + (i + 0.5) * rw,
        cy: -tM * 0.5,
        w: rw,
        h: tM,
      });
    }

    const dielectrics = [
      {
        z_top: hM,
        z_bottom: 0,
        dk: p.substrateEr,
        tand: p.substrateTanD,
        conductivity: 0,
        label: 'Core',
      },
    ];

    if (p.smThickness > 0) {
      dielectrics.push({
        z_top: hM + p.smThickness * 1e-6,
        z_bottom: hM,
        dk: p.smEr,
        tand: 0.025,
        conductivity: 0,
        label: 'SolderMask',
      });
    }

    return {
      signal,
      reference,
      dielectrics,
      rho: 1.724e-8,
      total_width_m: refSpan,
    };
  }

  private static addTracePolygon(
    out: BoundarySegment[],
    xBL: number,
    xBR: number,
    xTR: number,
    xTL: number,
    yBase: number,
    yTop: number,
    nSeg: number,
    conductorId: number,
    subEr: number,
    topEr: number
  ): void {
    const sideSeg = Math.max(6, nSeg >> 1);
    this.addSubdividedEdge(out, xBL, yBase, xBR, yBase, nSeg, 0, conductorId, 1.0, subEr);
    this.addSubdividedEdge(out, xBR, yBase, xTR, yTop, sideSeg, 0, conductorId, 1.0, topEr);
    this.addSubdividedEdge(out, xTR, yTop, xTL, yTop, nSeg, 0, conductorId, 1.0, topEr);
    this.addSubdividedEdge(out, xTL, yTop, xBL, yBase, sideSeg, 0, conductorId, 1.0, topEr);
  }

  private static addGroundPolygon(
    out: BoundarySegment[],
    xBL: number,
    xBR: number,
    xTR: number,
    xTL: number,
    yBase: number,
    yTop: number,
    nSeg: number,
    subEr: number,
    topEr: number
  ): void {
    const sideSeg = Math.max(4, nSeg >> 2);
    this.addSubdividedEdge(out, xBL, yBase, xBR, yBase, nSeg, 2, -1, 1.0, subEr);
    this.addSubdividedEdge(out, xBR, yBase, xTR, yTop, sideSeg, 2, -1, 1.0, topEr);
    this.addSubdividedEdge(out, xTR, yTop, xTL, yTop, nSeg, 2, -1, 1.0, topEr);
    this.addSubdividedEdge(out, xTL, yTop, xBL, yBase, sideSeg, 2, -1, 1.0, topEr);
  }

  private static addSubdividedEdge(
    out: BoundarySegment[],
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    count: number,
    type: number,
    conductorId: number,
    erInside: number,
    erOutside: number
  ): void {
    for (let i = 0; i < count; i++) {
      const t0 = i / count;
      const t1 = (i + 1) / count;
      out.push({
        x1: x1 + (x2 - x1) * t0,
        y1: y1 + (y2 - y1) * t0,
        x2: x1 + (x2 - x1) * t1,
        y2: y1 + (y2 - y1) * t1,
        type,
        conductorId,
        erInside,
        erOutside,
      });
    }
  }
}
