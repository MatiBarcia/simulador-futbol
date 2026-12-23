import { useMemo, useState } from 'react';
import type { Match, Team, TeamId } from '../domain/types.ts';
import { dayOf, matchesByDay, nextDay, UPCOMING_DAYS } from '../engine/agenda.ts';
import { dayTitle } from './format.ts';
import { MatchRow } from './MatchRow.tsx';
import { matchCompetition } from './simulator/labels.ts';

/**
 * Portada: los partidos del día. Si no hay ninguno confirmado en los próximos días lo dice, en vez de saltar a uno lejano.
 * Las flechas pasan por los días que tienen partidos confirmados.
 */
export function Home({ matches, teams }: { matches: Match[]; teams: Map<TeamId, Team> }) {
  const byDay = useMemo(() => matchesByDay(matches), [matches]);
  const [today] = useState(() => dayOf(new Date()));
  const [picked, setPicked] = useState<string>();
  const upcoming = nextDay([...byDay.keys()], today);
  const home = upcoming ?? today;
  const days = [...new Set([...byDay.keys(), home])].sort();
  const day = picked && days.includes(picked) ? picked : home;
  const i = days.indexOf(day);

  const groups = new Map<string, Match[]>();
  for (const m of byDay.get(day) ?? []) {
    const name = matchCompetition(m);
    groups.set(name, [...(groups.get(name) ?? []), m]);
  }
  const relative = day === today ? 'Hoy' : day === home ? 'Hoy no hay partidos. Los próximos:' : undefined;

  return (
    <section className="card">
      <div className="day-nav">
        <button type="button" aria-label="Día anterior con partidos" disabled={i === 0} onClick={() => setPicked(days[i - 1])}>
          ‹
        </button>
        <div aria-live="polite">
          {relative && <small>{relative}</small>}
          <h2>{dayTitle(day)}</h2>
          {day !== home && (
            <button type="button" className="link-button" onClick={() => setPicked(undefined)}>
              {home === today ? 'Volver a hoy' : 'Volver a los próximos'}
            </button>
          )}
        </div>
        <button type="button" aria-label="Día siguiente con partidos" disabled={i === days.length - 1} onClick={() => setPicked(days[i + 1])}>
          ›
        </button>
      </div>
      {groups.size === 0 && (
        <div className="no-matches">
          <p>No hay partidos confirmados en los próximos {UPCOMING_DAYS} días.</p>
          <a className="tool-button" href="#fixture">
            Ver el fixture
          </a>
        </div>
      )}
      {[...groups].map(([name, list]) => (
        <div key={name}>
          <h4 className="list-title">{name}</h4>
          <ul className="matches">
            {list.map((m) => (
              <MatchRow key={m.id} match={m} teams={teams} timeOnly />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
