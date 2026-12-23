// Traducción pura (sin red) de la ficha de un partido de ESPN.
import type { Lineup, MatchDetail, MatchEvent, MatchEventKind, MatchStat, Side } from '../../domain/details.ts';
import type { Match } from '../../domain/types.ts';
import { ESPN_CUP_LEAGUES } from './mapping.ts';
import type { EspnSummary } from './types.ts';

/** En qué liga de ESPN está un partido. */
export function espnLeagueOf(tournamentId: Match['tournamentId']): string {
  if (tournamentId === 'copa-de-la-liga') return 'arg.copa_lpf';
  return (ESPN_CUP_LEAGUES as Record<string, string>)[tournamentId] ?? 'arg.1';
}

function eventKind(type: string, scoring: boolean): MatchEventKind | undefined {
  if (type === 'own-goal') return 'own-goal';
  if (type === 'penalty---scored') return 'penalty-goal';
  if (scoring) return 'goal';
  if (type.startsWith('penalty---')) return 'penalty-missed';
  if (type === 'yellow-card') return 'yellow';
  if (type.includes('red')) return 'red';
  if (type === 'substitution') return 'substitution';
  return undefined; // inicio, entretiempo, demoras...
}

const STATS: { name: string; label: string; percent?: boolean }[] = [
  { name: 'possessionPct', label: 'Posesión', percent: true },
  { name: 'totalShots', label: 'Remates' },
  { name: 'shotsOnTarget', label: 'Remates al arco' },
  { name: 'saves', label: 'Atajadas' },
  { name: 'wonCorners', label: 'Córners' },
  { name: 'totalPasses', label: 'Pases' },
  { name: 'foulsCommitted', label: 'Faltas' },
  { name: 'offsides', label: 'Offsides' },
  { name: 'yellowCards', label: 'Amarillas' },
  { name: 'redCards', label: 'Rojas' },
];

export function mapSummary(s: EspnSummary): MatchDetail {
  const competitors = s.header?.competitions?.[0]?.competitors ?? [];
  const sides = new Map<string, Side>(competitors.map((c) => [c.team.id, c.homeAway]));

  const events = (s.keyEvents ?? []).flatMap((e): MatchEvent[] => {
    const kind = e.shootout ? undefined : eventKind(e.type.type, e.scoringPlay ?? false);
    const side = e.team && sides.get(e.team.id);
    const player = e.participants?.[0]?.athlete;
    if (!kind || !side || !player?.displayName) return [];
    const other = kind === 'goal' || kind === 'substitution' ? e.participants?.[1]?.athlete : undefined;
    return [
      {
        id: e.id,
        kind,
        minute: e.clock?.displayValue ?? '',
        side,
        player: player.displayName,
        ...(player.id && { playerId: player.id }),
        ...(other && { other: other.displayName, ...(other.id && { otherId: other.id }) }),
      },
    ];
  });

  const statsOf = (side: Side) => new Map((s.boxscore?.teams?.find((t) => t.homeAway === side)?.statistics ?? []).map((x) => [x.name, Number(x.displayValue)]));
  const home = statsOf('home');
  const away = statsOf('away');
  const stats = STATS.flatMap(({ name, label, percent }): MatchStat[] => {
    const h = home.get(name);
    const a = away.get(name);
    if (h === undefined || a === undefined || Number.isNaN(h) || Number.isNaN(a)) return [];
    return [{ label, home: h, away: a, ...(percent && { percent }) }];
  });

  const lineup = (side: Side): Lineup | undefined => {
    const team = s.rosters?.find((r) => r.homeAway === side);
    if (!team?.roster?.length) return undefined;
    const players = (starter: boolean) =>
      team.roster!.filter((p) => p.starter === starter).map((p) => ({ id: p.athlete.id, name: p.athlete.displayName, ...(p.jersey && { number: p.jersey }) }));
    return { ...(team.formation && { formation: team.formation }), starters: players(true), substitutes: players(false) };
  };
  const [homeLineup, awayLineup] = [lineup('home'), lineup('away')];

  const shots = (side: Side) =>
    (s.shootout?.find((t) => sides.get(t.id) === side)?.shots ?? []).map((x) => ({ player: x.player, scored: x.didScore }));

  return {
    ...(s.gameInfo?.venue?.fullName && { venue: s.gameInfo.venue.fullName }),
    events,
    stats,
    ...(homeLineup && awayLineup && { lineups: { home: homeLineup, away: awayLineup } }),
    ...(s.shootout?.length && { shootout: { home: shots('home'), away: shots('away') } }),
  };
}
