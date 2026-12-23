// Árbol de títulos nacionales: la Recopa de Campeones arriba y, hacia abajo, los títulos que definen quién la juega
// (art. 20–31 del reglamento LPF 2026, docs/REGLAS-2026.md secciones 1 y 7–10).
import type { Match, SeasonData, TeamId } from '../domain/types.ts';
import { knownTitle, seasonRules } from '../rules/lpf.ts';
import { matchWinner } from './bracket.ts';
import { evenCupOdds } from './cups.ts';
import { regularPhaseOver } from './league.ts';
import type { Objective, TeamOdds } from './simulate.ts';
import { computeStandings } from './standings.ts';
import { recopaTeams, supercopaArgentinaTeams, supercopaInternacionalTeams, type Finalists } from './titles.ts';

export interface Odds {
  teamId: TeamId;
  probability: number;
}

export type TitleState =
  /** Ya se jugó. */
  | { kind: 'decided'; champion: TeamId; runnerUp?: TeamId; score?: string; date?: string }
  /** Ya se sabe quiénes la juegan (un partido). */
  | { kind: 'match'; teams: [TeamId, TeamId]; date: string }
  /** Se está jugando o falta definir quién la gana: candidatos con su probabilidad de salir campeón. */
  | { kind: 'open'; odds: Odds[]; matches?: Pick<Match, 'homeId' | 'awayId' | 'date' | 'phase'>[] }
  /** Falta definir quiénes la juegan: probabilidad de cada equipo de jugarla. */
  | {
      kind: 'entrants';
      slots: number;
      odds: Odds[];
      /** Los demás ya están: el último lugar es del campeón de la Copa Argentina o, si ya estaba adentro, del subcampeón. */
      lastFromCopaArgentina?: boolean;
    }
  /** Depende de títulos que todavía ni empezaron. */
  | { kind: 'future' };

export type TitleKind = 'recopa' | 'supercopaArgentina' | 'supercopaInternacional' | 'trofeo' | 'copaArgentina' | 'liga' | 'apertura' | 'clausura';

export interface TitleNode {
  id: string;
  kind: TitleKind;
  year: number;
  /** Ids de los títulos que definen quién juega este. */
  inputs: string[];
  state: TitleState;
}

export const TREE_COLUMNS = 6;

export interface TitleGraph {
  /** Año de la Recopa de arriba. */
  year: number;
  /**
   * Filas de arriba hacia abajo. Cada título ocupa 2 de las `TREE_COLUMNS` columnas a partir de `col` (1 = la primera):
   * las posiciones están elegidas para que ninguna línea se cruce con otra.
   */
  levels: { id: string; col: number }[][];
  nodes: Record<string, TitleNode>;
}

export const TITLE_NAMES: Record<TitleKind, string> = {
  recopa: 'Recopa de Campeones',
  supercopaArgentina: 'Supercopa Argentina',
  supercopaInternacional: 'Supercopa Internacional',
  trofeo: 'Trofeo de Campeones',
  copaArgentina: 'Copa Argentina',
  liga: 'Campeón de Liga',
  apertura: 'Torneo Apertura',
  clausura: 'Torneo Clausura',
};

/** Quién juega cada título (para mostrarlo debajo del nombre). */
export const TITLE_RULES: Record<TitleKind, string> = {
  recopa: 'Triangular entre los campeones de la Copa Argentina, la Supercopa Argentina y la Supercopa Internacional del año anterior',
  supercopaArgentina: 'Ganador del Trofeo de Campeones vs. campeón de la Copa Argentina del año anterior',
  supercopaInternacional: 'Ganador del Trofeo de Campeones vs. Campeón de Liga del año anterior',
  trofeo: 'Campeón del Apertura vs. campeón del Clausura',
  copaArgentina: '64 equipos de todas las categorías, eliminación directa',
  liga: '1° de la tabla anual',
  apertura: 'Fase regular y playoffs',
  clausura: 'Fase regular y playoffs',
};

const id = (kind: TitleKind, year: number) => `${kind}-${year}`;

export interface TitleGraphInput {
  seasons: SeasonData[];
  /** Copas del año actual (Copa Argentina, Supercopa Argentina, ...). */
  cups: SeasonData[];
  current: number;
  /** Probabilidades de la simulación de la nube, si están. */
  odds?: TeamOdds[];
  /** Torneo que se está jugando (las probabilidades de "champion" son de ese torneo). */
  tournamentId?: string;
}

/**
 * El árbol que termina en la Recopa de `recopaYear`. La Recopa de N+1 la juegan los campeones de la Copa Argentina y las
 * Supercopas de N; las Supercopas de N salen del Trofeo, la Copa Argentina y el Campeón de Liga de N-1; el Trofeo, del
 * Apertura y el Clausura.
 */
export function buildTitleGraph(input: TitleGraphInput, recopaYear: number): TitleGraph {
  const n = recopaYear - 1; // año de las supercopas que definen esta Recopa
  const prev = n - 1; // año de los títulos que definen esas supercopas
  const nodes: Record<string, TitleNode> = {};
  const add = (kind: TitleKind, year: number, inputs: string[] = []) => {
    nodes[id(kind, year)] = { id: id(kind, year), kind, year, inputs, state: titleState(input, kind, year) };
  };
  add('recopa', recopaYear, [id('copaArgentina', n), id('supercopaArgentina', n), id('supercopaInternacional', n)]);
  add('copaArgentina', n);
  add('supercopaArgentina', n, [id('copaArgentina', prev), id('trofeo', prev)]);
  add('supercopaInternacional', n, [id('trofeo', prev), id('liga', prev)]);
  add('copaArgentina', prev);
  add('trofeo', prev, [id('apertura', prev), id('clausura', prev)]);
  add('liga', prev);
  add('apertura', prev);
  add('clausura', prev);
  return {
    year: recopaYear,
    // Cada supercopa arriba de los títulos que la definen; la Copa Argentina N (va directo a la Recopa) en el medio.
    levels: [
      [{ id: id('recopa', recopaYear), col: 3 }],
      [
        { id: id('supercopaArgentina', n), col: 1 },
        { id: id('copaArgentina', n), col: 3 },
        { id: id('supercopaInternacional', n), col: 5 },
      ],
      [
        { id: id('copaArgentina', prev), col: 1 },
        { id: id('trofeo', prev), col: 3 },
        { id: id('liga', prev), col: 5 },
      ],
      [
        { id: id('apertura', prev), col: 2 },
        { id: id('clausura', prev), col: 4 },
      ],
    ],
    nodes,
  };
}

function titleState(input: TitleGraphInput, kind: TitleKind, year: number): TitleState {
  const { current } = input;
  const odds = (objective: Objective) =>
    (input.odds ?? [])
      .map((o) => ({ teamId: o.teamId, probability: o[objective] }))
      .filter((o) => o.probability > 0)
      .sort((a, b) => b.probability - a.probability);
  const season = input.seasons.find((s) => s.season === year);

  switch (kind) {
    case 'apertura':
    case 'clausura': {
      const final = season?.matches.find((m) => m.tournamentId === kind && m.phase === 'final');
      const decided = final && finalResult(final);
      if (decided) return decided;
      if (year === current && input.tournamentId === kind) return { kind: 'open', odds: odds('champion') };
      return { kind: 'future' };
    }
    case 'liga': {
      // Se define al terminar la fase regular del Clausura, aunque falten los playoffs.
      if (season && (year < current || regularPhaseOver(season))) return { kind: 'decided', champion: leagueChampion(season) };
      if (year === current) return { kind: 'open', odds: odds('leagueChampion') };
      return { kind: 'future' };
    }
    case 'trofeo': {
      // Se juega después de la final del Clausura: si en estos datos todavía no se jugó, tampoco el Trofeo.
      const known = titleState(input, 'clausura', year).kind === 'decided' ? knownTitle(year, 'trofeo') : undefined;
      if (known) return { kind: 'decided', ...known };
      return year === current ? { kind: 'open', odds: odds('trofeo') } : { kind: 'future' };
    }
    case 'copaArgentina': {
      if (year !== current) {
        const known = knownTitle(year, 'copaArgentina');
        return known ? { kind: 'decided', ...known } : { kind: 'future' };
      }
      const matches = input.cups.find((c) => c.competition === 'copa-argentina')?.matches ?? [];
      const final = matches.find((m) => m.phase === 'final');
      const decided = final && finalResult(final);
      if (decided) return decided;
      const pending = matches.filter((m) => m.status !== 'finished' && m.status !== 'cancelled');
      const even = [...evenCupOdds(matches)].map(([teamId, probability]) => ({ teamId, probability })).sort((a, b) => b.probability - a.probability);
      return { kind: 'open', odds: even, matches: pending.map(({ homeId, awayId, date, phase }) => ({ homeId, awayId, date, phase })) };
    }
    case 'supercopaArgentina': {
      const known = year !== current ? knownTitle(year, 'supercopaArgentina') : undefined;
      if (known) return { kind: 'decided', ...known };
      if (year === current) {
        const final = input.cups.find((c) => c.competition === 'supercopa-argentina')?.matches.find((m) => m.phase === 'final');
        if (final) {
          const decided = finalResult(final);
          if (decided) return decided;
          return { kind: 'match', teams: [final.homeId, final.awayId], date: final.date };
        }
        const trofeo = titleState(input, 'trofeo', year - 1);
        const copa = titleState(input, 'copaArgentina', year - 1);
        if (trofeo.kind === 'decided' && trofeo.runnerUp && copa.kind === 'decided') {
          return certain(supercopaArgentinaTeams({ champion: trofeo.champion, runnerUp: trofeo.runnerUp }, copa.champion));
        }
      }
      return year === current + 1 ? { kind: 'entrants', slots: 2, odds: odds('superArg') } : { kind: 'future' };
    }
    case 'supercopaInternacional': {
      const known = knownTitle(year, 'supercopaInternacional');
      if (known) return { kind: 'decided', ...known };
      const previous = input.seasons.find((s) => s.season === year - 1);
      const trofeo = titleState(input, 'trofeo', year - 1);
      if (year === current && season && previous && trofeo.kind === 'decided') {
        // Descendieron los que ya no están en Primera.
        const stay = new Set(season.teams.map((t) => t.id));
        const relegated = new Set(previous.teams.map((t) => t.id).filter((t) => !stay.has(t)));
        return certain(supercopaInternacionalTeams(trofeo.champion, annualOrder(previous), relegated));
      }
      return year === current + 1 ? { kind: 'entrants', slots: 2, odds: odds('superInt') } : { kind: 'future' };
    }
    case 'recopa': {
      // La de este año: los títulos que la definen se jugaron el año pasado.
      if (year === current) {
        const [copa, superArg, superInt] = (['copaArgentina', 'supercopaArgentina', 'supercopaInternacional'] as const).map((k) => finalists(titleState(input, k, year - 1)));
        if (copa && superArg && superInt) return certain(recopaTeams(copa, superArg, superInt));
      }
      if (year !== current + 1) return { kind: 'future' };
      return (
        recopaEntrants(titleState(input, 'copaArgentina', current), titleState(input, 'supercopaArgentina', current), titleState(input, 'supercopaInternacional', current)) ?? {
          kind: 'entrants',
          slots: 3,
          odds: odds('recopa'),
        }
      );
    }
  }
}

const finalists = (s: TitleState): Finalists | undefined => (s.kind === 'decided' && s.runnerUp ? { champion: s.champion, runnerUp: s.runnerUp } : undefined);

type Outcome = Finalists & { probability: number };

/** Cómo puede terminar una supercopa: ya jugada, o 50 y 50 si se sabe quiénes la juegan. */
function supercopaOutcomes(s: TitleState): Outcome[] | undefined {
  const played = finalists(s);
  if (played) return [{ ...played, probability: 1 }];
  const teams = s.kind === 'match' ? s.teams : s.kind === 'entrants' && s.odds.every((o) => o.probability >= 1) ? s.odds.map((o) => o.teamId) : [];
  if (teams.length !== 2) return undefined;
  const [a, b] = teams;
  return [
    { champion: a, runnerUp: b, probability: 0.5 },
    { champion: b, runnerUp: a, probability: 0.5 },
  ];
}

/**
 * Campeón y subcampeón posibles de la Copa Argentina. El cuadro completo no viene en los datos: el subcampeón es cualquiera
 * de los que siguen en carrera, según sus chances, menos el rival que el campeón tiene ahora.
 */
function copaArgentinaOutcomes(s: TitleState): Outcome[] | undefined {
  const played = finalists(s);
  if (played) return [{ ...played, probability: 1 }];
  if (s.kind !== 'open' || s.odds.length < 2) return undefined;
  const isFinal = (s.matches ?? []).some((m) => m.phase === 'final');
  const rivals = new Map((isFinal ? [] : (s.matches ?? [])).flatMap((m) => [[m.homeId, m.awayId], [m.awayId, m.homeId]] as const));
  return s.odds.flatMap((c) => {
    const others = s.odds.filter((o) => o.teamId !== c.teamId && o.teamId !== rivals.get(c.teamId));
    const total = others.reduce((sum, o) => sum + o.probability, 0);
    return others.map((o) => ({ champion: c.teamId, runnerUp: o.teamId, probability: (c.probability * o.probability) / total }));
  });
}

/**
 * Quién juega la Recopa, recorriendo todos los finales posibles de los tres títulos que la definen. Si los mismos dos clubes
 * juegan las dos supercopas, están los dos seguro. El reglamento no dice quién entra si además esos dos juegan la final de la
 * Copa Argentina: en ese caso el tercer lugar queda sin asignar.
 */
function recopaEntrants(copa: TitleState, superArg: TitleState, superInt: TitleState): TitleState | undefined {
  const copas = copaArgentinaOutcomes(copa);
  const args = supercopaOutcomes(superArg);
  const ints = supercopaOutcomes(superInt);
  if (!copas || !args || !ints) return undefined;
  const chance = new Map<TeamId, number>();
  for (const c of copas) {
    for (const a of args) {
      for (const i of ints) {
        const p = c.probability * a.probability * i.probability;
        for (const t of new Set(recopaTeams(c, a, i))) chance.set(t, (chance.get(t) ?? 0) + p);
      }
    }
  }
  const odds = [...chance]
    // Las sumas de decimales pueden quedar apenas por debajo de 1.
    .map(([teamId, p]) => ({ teamId, probability: p > 1 - 1e-9 ? 1 : p }))
    .sort((x, y) => y.probability - x.probability);
  const samePair = [args[0].champion, args[0].runnerUp].sort().join() === [ints[0].champion, ints[0].runnerUp].sort().join();
  return { kind: 'entrants', slots: 3, odds, ...(samePair && copas.length > 1 && { lastFromCopaArgentina: true }) };
}

/** Ya se sabe quiénes la juegan, pero todavía no hay partido programado. */
const certain = (teams: TeamId[]): TitleState => ({ kind: 'entrants', slots: teams.length, odds: teams.map((teamId) => ({ teamId, probability: 1 })) });

function finalResult(final: Match): TitleState | undefined {
  const champion = matchWinner(final);
  if (!champion) return undefined;
  const home = champion === final.homeId;
  const runnerUp = home ? final.awayId : final.homeId;
  // El marcador, desde el lado del campeón.
  const [g1, g2] = home ? [final.homeGoals, final.awayGoals] : [final.awayGoals, final.homeGoals];
  const p = final.penalties && (home ? [final.penalties.home, final.penalties.away] : [final.penalties.away, final.penalties.home]);
  return { kind: 'decided', champion, runnerUp, score: `${g1}-${g2}${p ? ` (${p[0]}-${p[1]} pen.)` : ''}`, date: final.date };
}

/** Tabla anual de una temporada terminada, del primero al último. */
function annualOrder(season: SeasonData): TeamId[] {
  const rules = seasonRules(season.season);
  const matches = season.matches.filter((m) => m.phase === 'regular' && rules.annualTournaments.includes(m.tournamentId));
  return computeStandings(matches, season.teams.map((t) => t.id), 'general').map((r) => r.teamId);
}

const leagueChampion = (season: SeasonData): TeamId => annualOrder(season)[0];
