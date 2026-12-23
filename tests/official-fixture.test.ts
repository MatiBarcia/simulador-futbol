// Fixture oficial de la AFA y cómo se mezcla con lo que publica ESPN.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ProviderSeason } from '../src/adapters/DataProvider.ts';
import { mergeOfficialFixture, type OfficialFixture } from '../src/adapters/officialFixture.ts';
import { TEAMS } from '../src/adapters/teamIds.ts';
import type { Match } from '../src/domain/types.ts';

const official = JSON.parse(readFileSync(new URL('../data/fixtures/lpf-2027.json', import.meta.url), 'utf8')) as OfficialFixture;
const empty: ProviderSeason = { teams: [], tournaments: [], matches: [] };

describe('fixture oficial 2027', () => {
  it('tiene 15 fechas por torneo, con los 30 equipos una vez en cada una', () => {
    const ids = new Set(TEAMS.map((t) => t.id));
    for (const id of ['apertura', 'clausura']) {
      expect(official.tournaments[id].map((r) => r.round)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
      for (const r of official.tournaments[id]) {
        const teams = r.matches.flat();
        expect(new Set(teams).size).toBe(30);
        expect(teams.filter((t) => !ids.has(t))).toEqual([]);
      }
    }
  });

  it('en el año se cruzan todos, y solo los 15 clásicos se repiten, con la localía invertida', () => {
    const games = new Map<string, string[]>();
    for (const list of Object.values(official.tournaments))
      for (const [h, a] of list.flatMap((r) => r.matches)) {
        const k = [h, a].sort().join('|');
        games.set(k, [...(games.get(k) ?? []), h]);
      }
    expect(games.size).toBe((30 * 29) / 2);
    const repeated = [...games.values()].filter((homes) => homes.length > 1);
    expect(repeated).toHaveLength(15);
    for (const homes of repeated) expect(new Set(homes).size).toBe(2);
  });

  it('completa lo que falta y respeta lo que ya tiene el proveedor', () => {
    const espn: Match = {
      id: 'espn-1',
      tournamentId: 'clausura',
      phase: 'regular',
      date: '2027-09-11T21:30Z',
      homeId: 'river-plate',
      awayId: 'boca-juniors',
      status: 'scheduled',
      source: { provider: 'espn', externalId: '1' },
    };
    const merged = mergeOfficialFixture({ ...empty, matches: [espn] }, official, { clausura: 'Torneo Clausura' });
    expect(merged.matches).toHaveLength(450);
    expect(merged.tournaments.map((t) => t.id)).toEqual(['apertura', 'clausura']);
    const superclasico = merged.matches.filter((m) => m.tournamentId === 'clausura' && m.homeId === 'river-plate' && m.awayId === 'boca-juniors');
    expect(superclasico).toEqual([{ ...espn, round: 10 }]);
  });
});
