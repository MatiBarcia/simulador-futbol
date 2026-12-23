// Los partidos ordenados por día (para la portada) y por equipo (para su página). Sin React.
import { CUP_COMPETITIONS, type Match, type TeamId } from '../domain/types.ts';

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

/** Día `AAAA-MM-DD` en Argentina. */
export const dayOf = (date: Date | string): string => dayFormat.format(typeof date === 'string' ? new Date(date) : date);

/**
 * Qué se sabe del día de un partido. Sin horario confirmado, el día tampoco es firme: en la liga `date` es el domingo de esa
 * fecha (se reparte en varios días) y en las copas es un día de relleno de la fuente, igual para todos los cruces.
 */
export function dayStatus(m: Pick<Match, 'timeTbd' | 'tournamentId'>): 'confirmed' | 'weekend' | 'unknown' {
  if (!m.timeTbd) return 'confirmed';
  return (CUP_COMPETITIONS as readonly string[]).includes(m.tournamentId) ? 'unknown' : 'weekend';
}

const byDate = (a: Match, b: Match) => a.date.localeCompare(b.date);

/** Partidos de cada día, con los días en orden. Los que todavía no tienen el día confirmado quedan afuera. */
export function matchesByDay(matches: Match[]): Map<string, Match[]> {
  const days = new Map<string, Match[]>();
  for (const m of matches.filter((x) => dayStatus(x) === 'confirmed').sort(byDate)) {
    const day = dayOf(m.date);
    const list = days.get(day);
    if (list) list.push(m);
    else days.set(day, [m]);
  }
  return days;
}

/** Hasta cuántos días para adelante se busca el próximo partido. */
export const UPCOMING_DAYS = 7;

/** Hoy, si hay partidos, o el primer día que tenga dentro de los próximos 7. */
export function nextDay(days: string[], today: string): string | undefined {
  const limit = new Date(Date.parse(today) + UPCOMING_DAYS * 86_400_000).toISOString().slice(0, 10);
  return days.find((d) => d >= today && d <= limit);
}

const isOver = (m: Match) => m.status === 'finished' || m.status === 'cancelled';

/** Lo que viene (primero el más cercano) y lo que ya jugó (primero el más reciente) un equipo. */
export function teamAgenda(matches: Match[], teamId: TeamId): { upcoming: Match[]; played: Match[] } {
  const own = matches.filter((m) => m.homeId === teamId || m.awayId === teamId).sort(byDate);
  return { upcoming: own.filter((m) => !isOver(m)), played: own.filter((m) => m.status === 'finished').reverse() };
}

/** Partidos ya jugados entre dos equipos, el más reciente primero. */
export const headToHead = (matches: Match[], a: TeamId, b: TeamId): Match[] => teamAgenda(matches, a).played.filter((m) => m.homeId === b || m.awayId === b);
