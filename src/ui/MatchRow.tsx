import type { Match, Team, TeamId } from '../domain/types.ts';
import { matchDate, matchTime } from './format.ts';
import { matchHref } from './route.ts';
import { TeamCell } from './TeamCell.tsx';

interface Props {
  match: Match;
  teams: Map<TeamId, Team>;
  /** Solo la hora: cuando el día ya se ve arriba. */
  timeOnly?: boolean;
  /** Texto al lado de la fecha, ej. el torneo. */
  context?: string;
}

/** Un partido en una lista; al tocarlo se abre su ficha. */
export function MatchRow({ match: m, teams, timeOnly, context }: Props) {
  const played = m.homeGoals !== undefined && m.awayGoals !== undefined;
  const status =
    m.status === 'live' ? (m.clock ?? 'En juego') : m.status === 'postponed' ? 'Postergado' : m.status === 'suspended' ? 'Suspendido' : m.status === 'cancelled' ? 'Cancelado' : null;
  const when = timeOnly ? (m.status === 'finished' ? 'Final' : matchTime(m)) : matchDate(m);
  return (
    <li>
      <a href={matchHref(m.id)} className={`match ${m.status === 'live' ? 'is-live' : ''}`}>
        <span className="match-date">
          {status ?? when}
          {context && <span className="match-context"> · {context}</span>}
        </span>
        <span className="match-home">
          <TeamCell team={teams.get(m.homeId)} />
        </span>
        <span className="match-score">
          {played ? `${m.homeGoals} - ${m.awayGoals}` : 'vs'}
          {m.penalties && (
            <small>
              ({m.penalties.home}-{m.penalties.away} pen.)
            </small>
          )}
        </span>
        <span className="match-away">
          <TeamCell team={teams.get(m.awayId)} />
        </span>
      </a>
    </li>
  );
}
