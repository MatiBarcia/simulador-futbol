// Formato 2027: una sola tabla de 30, playoffs con los 16 mejores (docs/REGLAS-2027.md).
import { describe, expect, it } from 'vitest';
import type { Match, SeasonData } from '../src/domain/types.ts';
import { buildBracket } from '../src/engine/bracket.ts';
import { buildLeagueView } from '../src/engine/league.ts';
import { currentTournament } from '../src/engine/simulate.ts';
import { seasonRules } from '../src/rules/lpf.ts';

const TEAMS = Array.from({ length: 30 }, (_, i) => `equipo-${String(i + 1).padStart(2, '0')}`);

/**
 * Apertura de 15 fechas (todos contra todos por el método del círculo) y un Clausura programado. En el Apertura gana
 * siempre el de número más chico, así la tabla queda en orden: equipo-01 primero, equipo-30 último.
 */
function season2027(): SeasonData {
  const matches: Match[] = [];
  const order = [...TEAMS];
  for (let r = 0; r < 30; r++) {
    for (let i = 0; i < 15; i++) {
      const [homeId, awayId] = [order[i], order[29 - i]].sort();
      const apertura = r < 15;
      matches.push({
        id: `m-${r}-${i}`,
        tournamentId: apertura ? 'apertura' : 'clausura',
        phase: 'regular',
        round: (r % 15) + 1,
        date: new Date(Date.UTC(2027, 0, 20) + r * 7 * 864e5).toISOString(),
        homeId,
        awayId,
        status: apertura ? 'finished' : 'scheduled',
        ...(apertura ? { homeGoals: 1, awayGoals: 0 } : {}),
        source: { provider: 'test', externalId: `${r}-${i}` },
      });
    }
    order.splice(1, 0, order.pop()!);
  }
  return {
    competition: 'lpf',
    season: 2027,
    provider: 'test',
    generatedAt: '2027-05-01T00:00:00Z',
    teams: TEAMS.map((id) => ({ id, name: id, shortName: id })),
    tournaments: [
      { id: 'apertura', name: 'Torneo Apertura' },
      { id: 'clausura', name: 'Torneo Clausura' },
    ],
    matches,
  };
}

describe('temporada 2027', () => {
  it('arma una sola tabla con los 30 y marca a los 16 mejores para los playoffs', () => {
    const view = buildLeagueView([season2027()], 2027);
    const [table] = view.zones.apertura;
    expect(view.zones.apertura).toHaveLength(1);
    expect(table.group).toBe('');
    expect(table.rows).toHaveLength(30);
    expect([...table.playoffs].sort()).toEqual(TEAMS.slice(0, 16));
  });

  it('cruza 1-16, 8-9, 4-13, 5-12 / 2-15, 7-10, 3-14, 6-11 en octavos', () => {
    const view = buildLeagueView([season2027()], 2027);
    const [octavos] = buildBracket(view.zones.apertura, [], seasonRules(2027).playoffBracket);
    const n = (id: string | undefined) => Number(id?.slice(-2));
    expect(octavos.slots.map((s) => s.teams.map(n))).toEqual([
      [1, 16], [8, 9], [4, 13], [5, 12], [2, 15], [7, 10], [3, 14], [6, 11],
    ]);
    expect(octavos.slots[0].seeds).toEqual(['1', '16']);
  });

  it('sigue en el Apertura aunque el fixture del Clausura ya esté cargado, hasta que se juega su final', () => {
    const season = season2027();
    expect(currentTournament(season)).toBe('apertura');

    const final: Match = {
      ...season.matches[0],
      id: 'final',
      phase: 'final',
      round: undefined,
      homeId: 'equipo-01',
      awayId: 'equipo-02',
      homeGoals: 2,
      awayGoals: 1,
    };
    expect(currentTournament({ ...season, matches: [...season.matches, final] })).toBe('clausura');
  });
});
