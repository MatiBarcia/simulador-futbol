// Goleadores y asistidores, contados partido por partido. Sin red ni React.
import type { MatchDetail } from '../domain/details.ts';
import { isPlayed, type Match, type SeasonData, type TeamId } from '../domain/types.ts';

/** Un gol con autor (los goles en contra no cuentan para nadie). */
export interface ScoredGoal {
  teamId: TeamId;
  playerId: string;
  penalty?: true;
  assistId?: string;
}

/** Los goles de una temporada de la liga (public/data/lpf/goles-<año>.json). */
export interface SeasonGoals {
  season: number;
  /** Nombre de cada jugador, por id. */
  players: Record<string, string>;
  /** Goles de cada partido terminado, por id de partido. Si falta uno, la fuente todavía no lo tiene completo. */
  matches: Record<string, ScoredGoal[]>;
}

export interface Leader {
  playerId: string;
  player: string;
  /** El último equipo con el que sumó. */
  teamId: TeamId;
  value: number;
  /** Cuántos fueron de penal (solo en goles). */
  penalties: number;
}

/** Los goles de un partido, o undefined si no coinciden con el resultado (la fuente todavía no los cargó todos). */
export function goalsOf(match: Match, detail: MatchDetail): { goals: ScoredGoal[]; players: Record<string, string> } | undefined {
  const scored = detail.events.filter((e) => e.kind === 'goal' || e.kind === 'penalty-goal' || e.kind === 'own-goal');
  const count = (side: 'home' | 'away') => scored.filter((e) => e.side === side).length;
  if (count('home') !== match.homeGoals || count('away') !== match.awayGoals) return undefined;
  const players: Record<string, string> = {};
  const goals: ScoredGoal[] = [];
  for (const e of scored) {
    if (e.kind === 'own-goal') continue;
    if (!e.playerId) return undefined;
    players[e.playerId] = e.player;
    if (e.otherId && e.other) players[e.otherId] = e.other;
    goals.push({
      teamId: e.side === 'home' ? match.homeId : match.awayId,
      playerId: e.playerId,
      ...(e.kind === 'penalty-goal' && { penalty: true as const }),
      ...(e.otherId && { assistId: e.otherId }),
    });
  }
  return { goals, players };
}

/** Ranking de goles o asistencias en esos partidos (de más viejo a más nuevo), de mayor a menor. */
export function leaders(data: SeasonGoals, matches: Match[], kind: 'goals' | 'assists'): Leader[] {
  const rows = new Map<string, Leader>();
  for (const m of matches) {
    for (const g of data.matches[m.id] ?? []) {
      const id = kind === 'goals' ? g.playerId : g.assistId;
      if (!id) continue;
      const row = rows.get(id) ?? { playerId: id, player: data.players[id] ?? id, teamId: g.teamId, value: 0, penalties: 0 };
      row.teamId = g.teamId;
      row.value++;
      if (kind === 'goals' && g.penalty) row.penalties++;
      rows.set(id, row);
    }
  }
  return [...rows.values()].sort((a, b) => b.value - a.value || a.penalties - b.penalties || a.player.localeCompare(b.player, 'es'));
}

/** De qué temporada se muestran los goleadores: la actual o, hasta que se juegue su primer partido, la anterior. */
export const goalsSeason = (current: SeasonData): number => (current.matches.some(isPlayed) ? current.season : current.season - 1);
