import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseSeasonData } from '../src/domain/schema.ts';
import { simulationScope } from '../src/engine/scope.ts';

const read = (y: number) => parseSeasonData(JSON.parse(readFileSync(new URL(`../public/data/lpf/${y}.json`, import.meta.url), 'utf8')));

describe('simulationScope', () => {
  const seasons = [2024, 2025, 2026].map(read);
  const next = { season: read(2027), cups: [] };

  it('terminada la temporada, se simula la que viene con las 3 de sus promedios', () => {
    const scope = simulationScope({ seasons, cups: [], current: 2026, next });
    expect(scope.current).toBe(2027);
    expect(scope.seasons.map((s) => s.season)).toEqual([2025, 2026, 2027]);
  });

  it('si queda algún partido, o no hay fixture nuevo, sigue la actual', () => {
    const playing = seasons.map((s) => (s.season === 2026 ? { ...s, matches: s.matches.map((m, i) => (i === s.matches.length - 1 ? { ...m, status: 'scheduled' as const } : m)) } : s));
    expect(simulationScope({ seasons: playing, cups: [], current: 2026, next }).current).toBe(2026);
    expect(simulationScope({ seasons, cups: [], current: 2026 }).current).toBe(2026);
  });
});
