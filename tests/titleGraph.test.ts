import { describe, expect, it } from 'vitest';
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
  it('camino a la Recopa 2027: los títulos de 2026, con probabilidades', async () => {
    const { seasons, cups } = await load();
    const result = simulate({ seasons, cups, season: 2026, fixed: {}, iterations: 200, seed: 9 });
    const g = buildTitleGraph({ seasons, cups, current: 2026, odds: result.teams, tournamentId: result.tournamentId }, 2027);
    expect(g.levels.flat()).toHaveLength(8);
    // Una sola Copa Argentina: define la Supercopa Argentina y además da un lugar en la Recopa.
    expect(g.nodes['recopa-2027'].inputs).toContain('copaArgentina-2026');
    expect(g.nodes['supercopaArgentina-2027'].inputs.sort()).toEqual(['copaArgentina-2026', 'trofeo-2026']);
    expect(g.nodes['supercopaInternacional-2027'].inputs.sort()).toEqual(['liga-2026', 'trofeo-2026']);
    expect(g.nodes['trofeo-2026'].inputs.sort()).toEqual(['apertura-2026', 'clausura-2026']);

    expect(champion(g.nodes['apertura-2026'].state)).toBe('belgrano');
    for (const id of ['clausura-2026', 'trofeo-2026', 'liga-2026', 'copaArgentina-2026']) {
      const state = g.nodes[id].state;
      expect(state.kind).toBe('open');
      if (state.kind === 'open') expect(state.odds.reduce((s, o) => s + o.probability, 0)).toBeCloseTo(1, 10);
    }
    for (const [id, slots] of [['supercopaArgentina-2027', 2], ['supercopaInternacional-2027', 2], ['recopa-2027', 3]] as const) {
      const state = g.nodes[id].state;
      expect(state.kind).toBe('entrants');
      if (state.kind === 'entrants') expect(state.odds.reduce((s, o) => s + o.probability, 0)).toBeCloseTo(slots, 10);
    }
  });

  it('la Recopa 2028 depende de títulos que todavía no empezaron', async () => {
    const { seasons, cups } = await load();
    const g = buildTitleGraph({ seasons, cups, current: 2026 }, 2028);
    expect(g.nodes['recopa-2028'].state.kind).toBe('future');
    expect(g.nodes['trofeo-2027'].state.kind).toBe('future');
  });
});
