// Forma (parcial) de las respuestas de la API no oficial de ESPN. Solo los campos que usamos.

export interface EspnTeam {
  id: string;
  displayName: string;
  shortDisplayName: string;
  logo?: string;
}

export interface EspnCompetitor {
  homeAway: 'home' | 'away';
  score?: string;
  shootoutScore?: number;
  team: EspnTeam;
}

export interface EspnStatus {
  displayClock?: string;
  type: { name: string; state: 'pre' | 'in' | 'post'; shortDetail?: string };
}

export interface EspnEvent {
  id: string;
  date: string;
  season: { year: number; slug: string };
  status: EspnStatus;
  /** `timeValid: false` = horario a confirmar (la hora de `date` es de relleno). */
  competitions: { competitors: EspnCompetitor[]; timeValid?: boolean }[];
}

export interface EspnScoreboard {
  events: EspnEvent[];
}

export interface EspnStandings {
  children?: { name: string; standings: { entries: EspnStandingEntry[] } }[];
}

export interface EspnStandingEntry {
  team: EspnTeam;
  stats: { name: string; value?: number }[];
}

export interface EspnSummary {
  header?: { competitions?: { competitors: { homeAway: 'home' | 'away'; team: { id: string } }[] }[] };
  gameInfo?: { venue?: { fullName?: string } };
  boxscore?: { teams?: { homeAway: 'home' | 'away'; statistics?: { name: string; displayValue: string }[] }[] };
  rosters?: {
    homeAway: 'home' | 'away';
    formation?: string;
    roster?: { starter: boolean; jersey?: string; athlete: { id: string; displayName: string } }[];
  }[];
  keyEvents?: {
    id: string;
    type: { type: string };
    clock?: { displayValue: string };
    scoringPlay?: boolean;
    shootout?: boolean;
    team?: { id: string };
    participants?: { athlete: { id?: string; displayName: string } }[];
  }[];
  shootout?: { id: string; shots: { player: string; didScore: boolean }[] }[];
}
