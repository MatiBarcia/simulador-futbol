// Lo que se pide a la fuente recién cuando alguien abre un partido: no está en public/data.
export type Side = 'home' | 'away';

export type MatchEventKind = 'goal' | 'penalty-goal' | 'own-goal' | 'penalty-missed' | 'yellow' | 'red' | 'substitution';

export interface MatchEvent {
  id: string;
  kind: MatchEventKind;
  /** Minuto como se muestra, ej. "45'+2'". */
  minute: string;
  /** El equipo al que le cuenta (en un gol en contra, el que suma el gol). */
  side: Side;
  /** Quién hizo el gol o recibió la tarjeta; en un cambio, el que entra. */
  player: string;
  playerId?: string;
  /** Quién asistió; en un cambio, el que sale. */
  other?: string;
  otherId?: string;
}

export interface LineupPlayer {
  id: string;
  name: string;
  number?: string;
}

export interface Lineup {
  formation?: string;
  starters: LineupPlayer[];
  substitutes: LineupPlayer[];
}

export interface MatchStat {
  label: string;
  home: number;
  away: number;
  percent?: boolean;
}

export interface MatchDetail {
  venue?: string;
  events: MatchEvent[];
  stats: MatchStat[];
  lineups?: Record<Side, Lineup>;
  shootout?: Record<Side, { player: string; scored: boolean }[]>;
}
