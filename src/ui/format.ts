import type { Match } from '../domain/types.ts';
import { dayStatus } from '../engine/agenda.ts';

type When = Pick<Match, 'date' | 'timeTbd' | 'tournamentId'>;

export const dateFormat = new Intl.DateTimeFormat('es-AR', {
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'America/Argentina/Buenos_Aires',
});

const isSunday = (iso: string) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/Argentina/Buenos_Aires' }) === 'Sun';
const around = (iso: string) => (isSunday(iso) ? 'Fin de semana del' : 'Semana del');

/** Día y hora de un partido, o lo que se sepa si todavía no se confirmaron. */
export const matchDate = (m: When) => {
  const status = dayStatus(m);
  if (status === 'unknown') return 'Fecha a confirmar';
  return status === 'weekend' ? `${around(m.date)} ${shortDate.format(new Date(m.date))}` : dateFormat.format(new Date(m.date));
};

/** Los escudos de ESPN vienen en 500 px; el combiner de ESPN los achica. */
export const smallLogo = (url: string) => {
  const path = /a\.espncdn\.com(\/i\/teamlogos\/.+\.png)$/.exec(url)?.[1];
  return path ? `https://a.espncdn.com/combiner/i?img=${path}&w=48&h=48` : url;
};

/** "29/10" */
export const shortDate = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' });

const timeFormat = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' });

/** "19:00" */
export const matchTime = (m: Pick<Match, 'date'>) => timeFormat.format(new Date(m.date));

const longDay = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' });

/** "miércoles, 23 de diciembre" a partir de un día `AAAA-MM-DD`. */
export const dayTitle = (day: string) => longDay.format(new Date(`${day}T12:00:00-03:00`));

/** Escudo grande, para encabezados e imágenes. */
export const bigLogo = (url: string) => smallLogo(url).replace('w=48&h=48', 'w=128&h=128');
