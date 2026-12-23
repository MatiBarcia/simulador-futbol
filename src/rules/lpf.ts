// Reglas de la Liga Profesional que cambian por temporada. Ver docs/REGLAS-2026.md y docs/REGLAS-2027.md.
import type { Match, TeamId } from '../domain/types.ts';

export interface PromediosRules {
  /** Temporadas que se promedian (las últimas 3, incluida la actual). */
  seasons: number[];
  /** Qué partidos suman: solo la fase regular de cada torneo (art. 26; los playoffs no cuentan). */
  counts: (m: Match) => boolean;
  /** Decimales con los que se publica y compara el promedio. Se trunca, no se redondea (validado contra La Nación, 2026). */
  decimals: number;
}

export const promediosRules = (season: number): PromediosRules => ({
  seasons: [season - 2, season - 1, season],
  counts: (m) => m.phase === 'regular',
  decimals: 3,
});

/**
 * Cupos a las copas de la CONMEBOL del año siguiente (art. 27–28).
 * ⚠️ Para las copas 2028 (temporada 2027) el repechaje pasa al último que entra a copas: revisar con el reglamento 2027.
 */
export const qualificationRules = (season: number) => {
  void season;
  return { libertadoresTableSpots: 3, sudamericanaSpots: 6 };
};

/** Primer año en que se juega la Recopa de Campeones (art. 31.1). */
export const FIRST_RECOPA = 2027;

export type KnownTitleId = 'trofeo' | 'copaArgentina' | 'supercopaArgentina' | 'supercopaInternacional';

export interface KnownTitle {
  champion: TeamId;
  runnerUp: TeamId;
  score: string;
  date: string;
}

/** Títulos ya jugados que no vienen en los datos que bajamos de ESPN (se cargan a mano), por año en que se jugaron. */
const KNOWN_TITLES: Record<number, Partial<Record<KnownTitleId, KnownTitle>>> = {
  2025: {
    // Estudiantes 2-1 Platense, 20/12/2025 en San Nicolás.
    trofeo: { champion: 'estudiantes-lp', runnerUp: 'platense', score: '2-1', date: '2025-12-20' },
    // Ind. Rivadavia 2-2 Argentinos (5-3 por penales), 5/11/2025. En ESPN está en arg.copa 2025, que no se ingesta.
    copaArgentina: { champion: 'independiente-rivadavia', runnerUp: 'argentinos-juniors', score: '2-2 (5-3 pen.)', date: '2025-11-05' },
  },
  2026: {
    // River 4-0 Belgrano, 19/12/2026 en el Kempes.
    trofeo: { champion: 'river-plate', runnerUp: 'belgrano', score: '4-0', date: '2026-12-19' },
    // Boca 3-0 Platense, 2/12/2026. Desde 2027 la Copa Argentina 2026 deja de bajarse de ESPN.
    copaArgentina: { champion: 'boca-juniors', runnerUp: 'platense', score: '3-0', date: '2026-12-02' },
    // Estudiantes 3-2 Ind. Rivadavia, 12/11/2026. Igual que la Copa Argentina: desde 2027 no se baja más.
    supercopaArgentina: { champion: 'estudiantes-lp', runnerUp: 'independiente-rivadavia', score: '3-2', date: '2026-11-12' },
    // Rosario Central 3-1 Estudiantes, 26/09/2026 (docs/REGLAS-2026.md, sección 1).
    supercopaInternacional: { champion: 'rosario-central', runnerUp: 'estudiantes-lp', score: '3-1', date: '2026-09-26' },
  },
};

export const knownTitle = (year: number, id: KnownTitleId): KnownTitle | undefined => KNOWN_TITLES[year]?.[id];

export interface Promoted {
  /** Ascendidos ya confirmados. */
  teams: TeamId[];
  /** Ascensos que todavía se definen: cómo mostrarlos mientras tanto. */
  pending: { id: TeamId; name: string; shortName: string }[];
}

/**
 * Ascendidos de la Primera Nacional, por la temporada en que juegan en Primera. No vienen en los datos de la LPF de ESPN:
 * se cargan a mano hasta que ESPN publica el fixture de esa temporada.
 */
const PROMOTED: Record<number, Promoted> = {
  2027: {
    // Godoy Cruz: campeón de la Primera Nacional 2026 (3-1 a Tristán Suárez, 15/11/2026).
    // Deportivo Madryn: ganador del Reducido (figura en el fixture 2027 de la AFA).
    teams: ['godoy-cruz', 'deportivo-madryn'],
    pending: [],
  },
};

export const promotedFor = (season: number): Promoted => PROMOTED[season] ?? { teams: [], pending: [] };

/** Una posición de la fase regular: [zona, puesto]. Sin zonas, la zona es ''. */
export type Seed = [group: string, position: number];

/**
 * Cuadro fijo de los playoffs del Apertura/Clausura (art. 10–11 / 16–17), en el orden en que se dibuja la llave:
 * cada par consecutivo se cruza en la ronda siguiente (C1 = P1-P8, C4 = P4-P5, S1 = C1-C4, S2 = C2-C3).
 */
export const PLAYOFF_BRACKET_R16: [Seed, Seed][] = [
  [['A', 1], ['B', 8]], // P1
  [['B', 4], ['A', 5]], // P8
  [['B', 2], ['A', 7]], // P4
  [['A', 3], ['B', 6]], // P5
  [['B', 1], ['A', 8]], // P2
  [['A', 4], ['B', 5]], // P7
  [['A', 2], ['B', 7]], // P3
  [['B', 3], ['A', 6]], // P6
];

/**
 * Octavos desde 2027, con una sola tabla de 30 (docs/REGLAS-2027.md). El reglamento todavía no se publicó: suponemos el
 * cuadro habitual 1-16, 8-9, 4-13, 5-12 / 2-15, 7-10, 3-14, 6-11, así 1° y 2° solo se pueden cruzar en la final.
 */
export const PLAYOFF_BRACKET_R16_SINGLE_TABLE: [Seed, Seed][] = [
  [1, 16], [8, 9], [4, 13], [5, 12], [2, 15], [7, 10], [3, 14], [6, 11],
].map(([a, b]): [Seed, Seed] => [['', a], ['', b]]);

export interface SeasonRules {
  /** Torneos cuya fase regular forma la Tabla General (anual). */
  annualTournaments: string[];
  /** Torneos con fase regular (en zonas o en una sola tabla) y playoffs, en orden. */
  zoneTournaments: string[];
  /** Cuántos de cada zona (o de la tabla única) entran a los playoffs. */
  playoffSpotsPerZone: number;
  /** Cruces de octavos, en el orden en que se dibuja la llave. */
  playoffBracket: [Seed, Seed][];
  /** En el Clausura, los equipos en zona de descenso no juegan los playoffs (art. 14.1.2). */
  relegatedSkipPlayoffs: string[];
  relegation: { byPromedio: number; byAnnualTable: number };
}

export function seasonRules(season: number): SeasonRules {
  if (season === 2024) {
    return {
      annualTournaments: ['copa-de-la-liga', 'liga'],
      zoneTournaments: ['copa-de-la-liga'],
      playoffSpotsPerZone: 4,
      playoffBracket: PLAYOFF_BRACKET_R16,
      relegatedSkipPlayoffs: [],
      relegation: { byPromedio: 1, byAnnualTable: 1 },
    };
  }
  if (season >= 2027) {
    // Sin zonas: Apertura (fechas 1–15) y Clausura (16–30), cada uno con su tabla desde cero y playoffs con los 16 mejores.
    // ⚠️ Según lo aprobado por la Liga (oct. 2026). Revisar con el reglamento 2027 cuando salga: docs/REGLAS-2027.md.
    return {
      annualTournaments: ['apertura', 'clausura'],
      zoneTournaments: ['apertura', 'clausura'],
      playoffSpotsPerZone: 16,
      playoffBracket: PLAYOFF_BRACKET_R16_SINGLE_TABLE,
      relegatedSkipPlayoffs: ['clausura'],
      relegation: { byPromedio: 1, byAnnualTable: 1 },
    };
  }
  return {
    annualTournaments: ['apertura', 'clausura'],
    zoneTournaments: ['apertura', 'clausura'],
    playoffSpotsPerZone: 8,
    playoffBracket: PLAYOFF_BRACKET_R16,
    relegatedSkipPlayoffs: ['clausura'],
    relegation: { byPromedio: 1, byAnnualTable: 1 },
  };
}
