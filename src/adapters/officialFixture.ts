// Fixture oficial de la AFA (data/fixtures/lpf-<año>.json): completa lo que el proveedor todavía no publicó.
import type { Match, TeamId } from '../domain/types.ts';
import type { ProviderSeason } from './DataProvider.ts';

export interface OfficialFixture {
  season: number;
  source: string;
  /** Por torneo, las fechas de la fase regular: el domingo de cada una y sus partidos [local, visitante]. */
  tournaments: Record<string, { round: number; date: string; matches: [TeamId, TeamId][] }[]>;
}

const PROVIDER_ID = 'afa';

/** En cada torneo dos equipos se cruzan una sola vez en la fase regular: alcanza para reconocer el partido. */
const key = (tournamentId: string, a: TeamId, b: TeamId) => [tournamentId, ...[a, b].sort()].join('|');

/**
 * Suma los partidos oficiales que el proveedor no tiene. Si ya lo tiene, manda el del proveedor (día, horario, resultado)
 * y del oficial solo se toma el número de fecha, que así no hay que inferirlo.
 */
export function mergeOfficialFixture(raw: ProviderSeason, official: OfficialFixture, names: Record<string, string>): ProviderSeason {
  const rounds = new Map<string, number>();
  for (const [id, list] of Object.entries(official.tournaments))
    for (const r of list) for (const [home, away] of r.matches) rounds.set(key(id, home, away), r.round);

  const known = new Set<string>();
  const matches = raw.matches.map((m): Match => {
    if (m.phase !== 'regular') return m;
    const k = key(m.tournamentId, m.homeId, m.awayId);
    known.add(k);
    const round = rounds.get(k);
    return round === undefined ? m : { ...m, round };
  });

  const tournaments = [...raw.tournaments];
  for (const [id, list] of Object.entries(official.tournaments)) {
    if (!tournaments.some((t) => t.id === id)) tournaments.push({ id, name: names[id] ?? id });
    for (const r of list) {
      for (const [homeId, awayId] of r.matches) {
        if (known.has(key(id, homeId, awayId))) continue;
        const externalId = `${official.season}-${id}-${r.round}-${homeId}-${awayId}`;
        matches.push({
          id: `${PROVIDER_ID}-${externalId}`,
          tournamentId: id,
          phase: 'regular',
          round: r.round,
          date: `${r.date}T20:00Z`, // 17:00 de Argentina, solo para que caiga en ese día
          timeTbd: true,
          homeId,
          awayId,
          status: 'scheduled',
          source: { provider: PROVIDER_ID, externalId },
        });
      }
    }
  }
  return { ...raw, tournaments, matches };
}
