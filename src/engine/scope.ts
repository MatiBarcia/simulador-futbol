// Qué temporada se simula. La usan la nube (scripts/precompute.ts) y la página: las dos tienen que elegir lo mismo.
import type { SeasonData } from '../domain/types.ts';

export interface SimulationScope {
  seasons: SeasonData[];
  /** Copas de la temporada que se simula. */
  cups: SeasonData[];
  current: number;
}

/** Ya se jugó todo lo de la temporada, playoffs incluidos. */
export const seasonOver = (season: SeasonData): boolean =>
  season.matches.length > 0 &&
  season.matches.some((m) => m.tournamentId === 'clausura' && m.phase === 'final') &&
  season.matches.every((m) => m.status === 'finished' || m.status === 'cancelled');

/** La temporada actual o, si ya terminó y salió el fixture de la que viene, esa (con las 3 temporadas de sus promedios). */
export function simulationScope(data: SimulationScope & { next?: { season: SeasonData; cups: SeasonData[] } }): SimulationScope {
  const { seasons, cups, current, next } = data;
  const season = seasons.find((s) => s.season === current);
  if (!next || !season || !seasonOver(season)) return { seasons, cups, current };
  const year = next.season.season;
  return { seasons: [...seasons, next.season].filter((s) => s.season > year - 3), cups: next.cups, current: year };
}
