import { GeometryGenerator, GeometryParams } from '../GeometryGenerator';

const baseParams: GeometryParams = {
  structure: 'microstrip',
  traceWidthBottom: 150,
  traceSpacing: 150,
  coplanarGap: 150,
  traceThickness: 35,
  etchFactor: 0.25,
  substrateHeight: 100,
  upperHeight: 100,
  substrateEr: 4.2,
  upperEr: 4.2,
  substrateTanD: 0.02,
  smThickness: 20,
  smEr: 3.5,
  segmentsPerEdge: 12,
};

describe('GeometryGenerator', () => {
  test('generates single-ended trapezoidal microstrip with valid top width', () => {
    const res = GeometryGenerator.generate(baseParams);
    expect(res.topWidthMicrons).toBeCloseTo(132.5, 4);
    expect(res.isDifferential).toBe(false);
    expect(res.segments.length).toBeGreaterThan(50);

    const conductorSegs = res.segments.filter((s) => s.type === 0);
    expect(conductorSegs.every((s) => s.conductorId === 0)).toBe(true);
    expect(conductorSegs.every((s) => s.y1 >= 100 && s.y2 >= 100)).toBe(true);
  });

  test('generates differential microstrip with two distinct conductors and bridged solder mask', () => {
    const res = GeometryGenerator.generate({
      ...baseParams,
      structure: 'diff_microstrip',
      traceSpacing: 30,
    });
    expect(res.isDifferential).toBe(true);
    const c0 = res.segments.filter((s) => s.type === 0 && s.conductorId === 0);
    const c1 = res.segments.filter((s) => s.type === 0 && s.conductorId === 1);
    expect(c0.length).toBeGreaterThan(0);
    expect(c1.length).toBe(c0.length);
  });

  test('generates offset stripline with upper ground reference plane', () => {
    const res = GeometryGenerator.generate({
      ...baseParams,
      structure: 'diff_stripline',
      substrateHeight: 100,
      upperHeight: 120,
    });
    const upperGnd = res.segments.filter((s) => s.type === 2);
    expect(upperGnd.length).toBeGreaterThan(0);
    expect(upperGnd[0].y1).toBeCloseTo(255, 4);
  });

  test('generates CPWG with coplanar ground conductors', () => {
    const res = GeometryGenerator.generate({
      ...baseParams,
      structure: 'cpwg',
      coplanarGap: 120,
    });
    const gndSegs = res.segments.filter((s) => s.type === 2);
    expect(gndSegs.length).toBeGreaterThan(0);
  });

  test('produces deterministic filament dump for sub-GHz solver', () => {
    const res = GeometryGenerator.generate(baseParams);
    expect(res.filamentDump.signal.length).toBe(18);
    expect(res.filamentDump.reference.length).toBe(16);
    expect(res.filamentDump.dielectrics.length).toBe(2);
  });
});
