import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseSeasonData } from '../src/domain/schema.ts';
import { CUP_COMPETITIONS, type SeasonData } from '../src/domain/types.ts';
import { simulate } from '../src/engine/simulate.ts';
import { buildTitleGraph, type TitleState } from '../src/engine/titleGraph.ts';
import { inferRounds } from '../src/engine/rounds.ts';
import { fixtureProvider } from './helpers.ts';

async function load() {
  const provider = fixtureProvider();
  const seasons: SeasonData[] = await Promise.all(
    [2024, 2025, 2026].map(async (season) => {
      const s = await provider.getSeason('lpf', season);
      return { competition: 'lpf' as const, season, provider: 'espn', generatedAt: '', ...s, matches: inferRounds(s.matches) };
    }),
  );
  const cups: SeasonData[] = await Promise.all(
    CUP_COMPETITIONS.map(async (competition) => ({ competition, season: 2026, provider: 'espn', generatedAt: '', ...(await provider.getSeason(competition, 2026)) })),
  );
  return { seasons, cups };
}

const champion = (state: TitleState) => (state.kind === 'decided' ? state.champion : state.kind);

describe('buildTitleGraph', () => {
  it('camino a la Recopa 2027: los títulos de 2025 ya jugados', async () => {
    const { seasons, cups } = await load();
    const g = buildTitleGraph({ seasons, cups, current: 2026 }, 2027);
    expect(g.levels.flat()).toHaveLength(9);
    // Ningún título se superpone con otro en su fila.
    for (const level of g.levels) for (let i = 1; i < level.length; i++) expect(level[i].col).toBeGreaterThanOrEqual(level[i - 1].col + 2);
    expect(champion(g.nodes['apertura-2025'].state)).toBe('platense');
    expect(champion(g.nodes['clausura-2025'].state)).toBe('estudiantes-lp');
    expect(champion(g.nodes['trofeo-2025'].state)).toBe('estudiantes-lp');
    expect(champion(g.nodes['copaArgentina-2025'].state)).toBe('independiente-rivadavia');
    expect(champion(g.nodes['liga-2025'].state)).toBe('rosario-central');
    expect(champion(g.nodes['supercopaInternacional-2026'].state)).toBe('rosario-central');
    // La Supercopa Argentina 2026 todavía no se jugó: Estudiantes (Trofeo 2025) vs Ind. Rivadavia (Copa Argentina 2025).
    expect(g.nodes['supercopaArgentina-2026'].state).toMatchObject({ kind: 'match', teams: ['estudiantes-lp', 'independiente-rivadavia'] });
    expect(g.nodes['copaArgentina-2026'].state.kind).toBe('open');
    expect(g.nodes['recopa-2027'].state.kind).toBe('entrants');
    // El Clausura 2025 se definió por penales: el marcador va desde el lado del campeón.
    expect(g.nodes['clausura-2025'].state).toMatchObject({ runnerUp: 'racing-club', score: '1-1 (5-4 pen.)' });
  });

  it('camino a la Recopa 2028: los títulos de 2026, con probabilidades', async () => {
    const { seasons, cups } = await load();
    const result = simulate({ seasons, cups, season: 2026, fixed: {}, iterations: 200, seed: 9 });
    const g = buildTitleGraph({ seasons, cups, current: 2026, odds: result.teams, tournamentId: result.tournamentId }, 2028);
    expect(champion(g.nodes['apertura-2026'].state)).toBe('belgrano');
    for (const id of ['clausura-2026', 'trofeo-2026', 'liga-2026', 'copaArgentina-2026']) {
      const state = g.nodes[id].state;
      expect(state.kind).toBe('open');
      if (state.kind === 'open') expect(state.odds.reduce((s, o) => s + o.probability, 0)).toBeCloseTo(1, 10);
    }
    const superArg = g.nodes['supercopaArgentina-2027'].state;
    expect(superArg.kind).toBe('entrants');
    if (superArg.kind === 'entrants') expect(superArg.odds.reduce((s, o) => s + o.probability, 0)).toBeCloseTo(2, 10);
    expect(g.nodes['recopa-2028'].state.kind).toBe('future');
  });

  it('empezada la temporada 2027, los títulos de 2026 siguen definidos y se sabe quién juega las supercopas', () => {
    const read = (y: number) => parseSeasonData(JSON.parse(readFileSync(new URL(`../public/data/lpf/${y}.json`, import.meta.url), 'utf8')));
    const g = buildTitleGraph({ seasons: [2025, 2026, 2027].map(read), cups: [], current: 2027 }, 2028);
    expect(champion(g.nodes['clausura-2026'].state)).toBe('river-plate');
    expect(g.nodes['trofeo-2026'].state).toMatchObject({ kind: 'decided', champion: 'river-plate', runnerUp: 'belgrano', score: '4-0' });
    expect(champion(g.nodes['copaArgentina-2026'].state)).toBe('boca-juniors');
    expect(champion(g.nodes['liga-2026'].state)).toBe('boca-juniors');
    for (const id of ['supercopaArgentina-2027', 'supercopaInternacional-2027']) {
      expect(g.nodes[id].state).toEqual({
        kind: 'entrants',
        slots: 2,
        odds: [{ teamId: 'river-plate', probability: 1 }, { teamId: 'boca-juniors', probability: 1 }],
      });
    }
  });

  it('River y Boca juegan las dos supercopas 2027: están seguro en la Recopa 2028, gane quien gane la Copa Argentina', () => {
    const read = (path: string) => parseSeasonData(JSON.parse(readFileSync(new URL(`../public/data/${path}.json`, import.meta.url), 'utf8')));
    const seasons = [2025, 2026, 2027].map((y) => read(`lpf/${y}`));
    // La primera ronda, sin resultados (el archivo se actualiza solo).
    const copa = read('copa-argentina/2027');
    const matches = copa.matches
      .filter((m) => m.phase === 'round-of-64')
      .map(({ id, tournamentId, phase, date, homeId, awayId, source }) => ({ id, tournamentId, phase, date, homeId, awayId, source, status: 'scheduled' as const }));
    const recopa = (cup: SeasonData['matches']) => {
      const state = buildTitleGraph({ seasons, cups: [{ ...copa, matches: cup }], current: 2027 }, 2028).nodes['recopa-2028'].state;
      if (state.kind !== 'entrants') throw new Error(state.kind);
      return { ...state, sure: state.odds.filter((o) => o.probability === 1).map((o) => o.teamId).sort() };
    };
    const open = recopa(matches);
    expect(open.sure).toEqual(['boca-juniors', 'river-plate']);
    expect(open.lastFromCopaArgentina).toBe(true);
    // Tres lugares, salvo si River y Boca juegan la final de la Copa Argentina (el reglamento no lo contempla).
    const total = open.odds.reduce((s, o) => s + o.probability, 0);
    expect(total).toBeGreaterThan(2.999);
    expect(total).toBeLessThanOrEqual(3);

    const final = (homeId: string, awayId: string) => [{ ...matches[0], phase: 'final' as const, homeId, awayId, status: 'finished' as const, homeGoals: 1, awayGoals: 0 }];
    expect(recopa(final('talleres', 'lanus')).sure).toEqual(['boca-juniors', 'river-plate', 'talleres']);
    expect(recopa(final('river-plate', 'lanus')).sure).toEqual(['boca-juniors', 'lanus', 'river-plate']);
    // Con la final programada, el tercero sale de los dos que la juegan.
    const pending = [{ ...matches[0], phase: 'final' as const, homeId: 'river-plate', awayId: 'lanus' }];
    expect(recopa(pending).sure).toEqual(['boca-juniors', 'lanus', 'river-plate']);
  });

  it('en 2027 la Recopa de ese año muestra a sus tres participantes', () => {
    const read = (y: number) => parseSeasonData(JSON.parse(readFileSync(new URL(`../public/data/lpf/${y}.json`, import.meta.url), 'utf8')));
    const g = buildTitleGraph({ seasons: [2025, 2026, 2027].map(read), cups: [], current: 2027 }, 2027);
    const { 'recopa-2027': recopa, ...inputs } = g.nodes;
    expect(recopa.state).toEqual({
      kind: 'entrants',
      slots: 3,
      odds: ['boca-juniors', 'estudiantes-lp', 'rosario-central'].map((teamId) => ({ teamId, probability: 1 })),
    });
    for (const node of Object.values(inputs)) expect([node.id, node.state.kind]).toEqual([node.id, 'decided']);
  });

  it('el Trofeo 2026 ya jugado no se sortea en la simulación', () => {
    const read = (path: string) => parseSeasonData(JSON.parse(readFileSync(new URL(`../public/data/${path}/2026.json`, import.meta.url), 'utf8')));
    const result = simulate({ seasons: [read('lpf')], cups: CUP_COMPETITIONS.map(read), season: 2026, fixed: {}, iterations: 50, seed: 3 });
    const probability = (o: 'trofeo' | 'superArg' | 'superInt') => result.teams.filter((t) => t[o] > 0).map((t) => [t.teamId, t[o]]).sort();
    expect(probability('trofeo')).toEqual([['river-plate', 1]]);
    expect(probability('superArg')).toEqual([['boca-juniors', 1], ['river-plate', 1]]);
    expect(probability('superInt')).toEqual([['boca-juniors', 1], ['river-plate', 1]]);
  });
});
