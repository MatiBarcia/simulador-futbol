// Arma todas las tablas de una temporada de la LPF a partir de los datos crudos. Sin React.
import type { SeasonData, TeamId } from '../domain/types.ts';
import { promediosRules, promotedFor, seasonRules } from '../rules/lpf.ts';
import { computePromedios, type PromedioRow } from './promedios.ts';
import { computeStandings, type RankedRow } from './standings.ts';

export interface ZoneTable {
  group: string;
  rows: RankedRow[];
  /** Equipos que hoy entrarían a los playoffs. */
  playoffs: Set<TeamId>;
}

export interface LeagueView {
  season: number;
  zones: Record<string, ZoneTable[]>; // por torneo
  annual: RankedRow[];
  promedios: PromedioRow[];
  /** Promedios del año que viene: solo las 2 temporadas que siguen contando (N-1 y N). */
  nextPromedios: PromedioRow[];
  /** Quién desciende si el torneo terminara hoy. */
  relegated: { byPromedio: TeamId[]; byAnnualTable: TeamId[] };
}

export function buildLeagueView(seasons: SeasonData[], season: number): LeagueView {
  const current = seasons.find((s) => s.season === season);
  if (!current) throw new Error(`Falta la temporada ${season}`);
  const rules = seasonRules(season);
  const teamIds = current.teams.map((t) => t.id);
  const nameOf = (id: TeamId) => current.teams.find((t) => t.id === id)?.name ?? id;

  const annualMatches = current.matches.filter((m) => m.phase === 'regular' && rules.annualTournaments.includes(m.tournamentId));
  const annual = computeStandings(annualMatches, teamIds, 'general', nameOf);

  const data = seasons.map((s) => ({ season: s.season, matches: s.matches }));
  const p = promediosRules(season);
  const promedios = computePromedios(data, teamIds, p.seasons, p.counts, p.decimals);
  const pNext = promediosRules(season + 1);
  const nextPromedios = computePromedios(data, teamIds, pNext.seasons, pNext.counts, pNext.decimals);

  const byPromedio = promedios.slice(-rules.relegation.byPromedio).map((r) => r.teamId);
  const byAnnualTable = annual
    .filter((r) => !byPromedio.includes(r.teamId))
    .slice(-rules.relegation.byAnnualTable)
    .map((r) => r.teamId);
  const relegatedNow = new Set([...byPromedio, ...byAnnualTable]);

  const zones: Record<string, ZoneTable[]> = {};
  for (const tournament of current.tournaments) {
    if (!rules.zoneTournaments.includes(tournament.id)) continue;
    // Sin zonas (desde 2027): una sola tabla con todos.
    const groups = tournament.groups ?? { '': teamIds };
    const matches = current.matches.filter((m) => m.tournamentId === tournament.id && m.phase === 'regular');
    if (matches.length === 0) continue;
    const skipRelegated = rules.relegatedSkipPlayoffs.includes(tournament.id);
    zones[tournament.id] = Object.entries(groups).map(([group, ids]) => {
      const rows = computeStandings(matches, ids, 'zone', nameOf);
      const eligible = rows.filter((r) => !(skipRelegated && relegatedNow.has(r.teamId)));
      return { group, rows, playoffs: new Set(eligible.slice(0, rules.playoffSpotsPerZone).map((r) => r.teamId)) };
    });
  }

  return { season, zones, annual, promedios, nextPromedios, relegated: { byPromedio, byAnnualTable } };
}

/** Ya se jugaron todos los partidos que suman para la tabla anual (y por lo tanto para los descensos). */
export function regularPhaseOver(season: SeasonData): boolean {
  const rules = seasonRules(season.season);
  const annual = season.matches.filter((m) => m.phase === 'regular' && rules.annualTournaments.includes(m.tournamentId));
  return annual.length > 0 && annual.every((m) => m.status === 'finished' || m.status === 'cancelled');
}

export interface NextSeason {
  season: number;
  /** Los que siguen en Primera más los ascendidos ya confirmados. */
  teams: TeamId[];
  promoted: TeamId[];
  /** Ascensos que todavía se definen (con un nombre provisorio). */
  pendingPromoted: { id: TeamId; name: string; shortName: string }[];
  relegated: { byPromedio: TeamId[]; byAnnualTable: TeamId[] };
  /** Si los descensos ya son definitivos o son los de hoy. */
  relegationDecided: boolean;
}

/** Quiénes juegan la temporada que viene, antes de que haya fixture: los que no descienden más los que ascienden. */
export function nextSeason(current: SeasonData, view: LeagueView): NextSeason {
  const relegated = new Set([...view.relegated.byPromedio, ...view.relegated.byAnnualTable]);
  const promoted = promotedFor(view.season + 1);
  return {
    season: view.season + 1,
    teams: [...current.teams.map((t) => t.id).filter((id) => !relegated.has(id)), ...promoted.teams],
    promoted: promoted.teams,
    pendingPromoted: promoted.pending,
    relegated: view.relegated,
    relegationDecided: regularPhaseOver(current),
  };
}
