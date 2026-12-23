import { useMemo, useState } from 'react';
import { createProvider } from '../adapters/index.ts';
import type { Lineup, MatchDetail, MatchEvent, Side } from '../domain/details.ts';
import type { Match, Team, TeamId } from '../domain/types.ts';
import { headToHead, teamAgenda } from '../engine/agenda.ts';
import { bigLogo, matchDate } from './format.ts';
import { MatchRow } from './MatchRow.tsx';
import { teamHref } from './route.ts';
import { Segmented } from './Segmented.tsx';
import { matchCompetition } from './simulator/labels.ts';
import { useRemote } from './useRemote.ts';

type View = 'events' | 'lineups' | 'stats';
type Teams = Map<TeamId, Team>;

const LIVE_POLL_MS = 30_000;

export function MatchPage({ matchId, matches, teams }: { matchId: string; matches: Match[]; teams: Teams }) {
  const match = matches.find((m) => m.id === matchId);
  if (!match) return <p className="status">No encontramos ese partido.</p>;
  return <MatchFile key={match.id} match={match} matches={matches} teams={teams} />;
}

function MatchFile({ match: m, matches, teams }: { match: Match; matches: Match[]; teams: Teams }) {
  const started = m.status === 'live' || m.status === 'finished';
  // El estado va en la clave: cuando el partido empieza o termina, se vuelve a pedir.
  const detail = useRemote(`${m.id}:${started ? m.status : ''}`, () => createProvider().getMatchDetail(m), m.status === 'live' ? LIVE_POLL_MS : undefined);
  const data = detail.status === 'ready' ? detail.data : undefined;
  const status = { live: m.clock ?? 'En juego', finished: 'Finalizado', postponed: 'Postergado', suspended: 'Suspendido', cancelled: 'Cancelado', scheduled: '' }[m.status];
  const goals = data?.events.filter((e) => e.kind === 'goal' || e.kind === 'penalty-goal' || e.kind === 'own-goal') ?? [];

  return (
    <>
      <section className={`card match-head ${m.status === 'live' ? 'is-live' : ''}`}>
        <p>{matchCompetition(m)}</p>
        <div className="match-head-teams">
          <HeadTeam team={teams.get(m.homeId)} />
          <div className="match-head-score">
            <strong>{m.homeGoals !== undefined ? `${m.homeGoals} - ${m.awayGoals}` : 'vs'}</strong>
            {m.penalties && (
              <span>
                Penales: {m.penalties.home} - {m.penalties.away}
              </span>
            )}
            {status && <span className="match-head-status">{status}</span>}
          </div>
          <HeadTeam team={teams.get(m.awayId)} />
        </div>
        {goals.length > 0 && (
          <div className="match-head-goals">
            {(['home', 'away'] as const).map((side) => (
              <ul key={side}>
                {goals
                  .filter((g) => g.side === side)
                  .map((g) => (
                    <li key={g.id}>
                      {g.player} {g.minute}
                      {g.kind === 'penalty-goal' && ' (p)'}
                      {g.kind === 'own-goal' && ' (e/c)'}
                    </li>
                  ))}
              </ul>
            ))}
          </div>
        )}
        <p className="match-head-when">
          {matchDate(m)}
          {data?.venue && ` · ${data.venue}`}
        </p>
      </section>
      {started && detail.status === 'loading' && <p className="status">Cargando el detalle…</p>}
      {started && detail.status === 'error' && <p className="status">No se pudo cargar el detalle. Probá de nuevo en un rato.</p>}
      {started && data && <Detail data={data} />}
      {!started && <Previous match={m} matches={matches} teams={teams} />}
    </>
  );
}

function HeadTeam({ team }: { team: Team | undefined }) {
  if (!team) return <span className="head-team">A definir</span>;
  return (
    <a className="head-team" href={teamHref(team.id)}>
      {team.logoUrl ? <img src={bigLogo(team.logoUrl)} alt="" width={52} height={52} /> : <span className="logo-placeholder" />}
      <span>{team.shortName}</span>
    </a>
  );
}

function Detail({ data }: { data: MatchDetail }) {
  const views: { id: View; label: string }[] = [
    { id: 'events', label: 'Resumen' },
    ...(data.lineups ? [{ id: 'lineups' as const, label: 'Formaciones' }] : []),
    ...(data.stats.length ? [{ id: 'stats' as const, label: 'Estadísticas' }] : []),
  ];
  const [picked, setPicked] = useState<View>('events');
  const view = views.some((v) => v.id === picked) ? picked : 'events';
  return (
    <section className="card">
      {views.length > 1 && (
        <div className="card-tools">
          <Segmented label="Detalle del partido" options={views} value={view} onChange={setPicked} />
        </div>
      )}
      {view === 'events' && <Events data={data} />}
      {view === 'lineups' && data.lineups && <Lineups lineups={data.lineups} />}
      {view === 'stats' && (
        <ul className="stats">
          {data.stats.map((s) => {
            const total = s.home + s.away;
            const show = (n: number) => (s.percent ? `${Math.round(n)}%` : n);
            return (
              <li key={s.label}>
                <strong>{show(s.home)}</strong>
                <span>{s.label}</span>
                <strong>{show(s.away)}</strong>
                <div className="stat-bar" aria-hidden>
                  <span style={{ width: `${total ? (s.home / total) * 100 : 50}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const EVENT: Record<MatchEvent['kind'], { icon: string; text: string }> = {
  goal: { icon: '⚽', text: 'Gol' },
  'penalty-goal': { icon: '⚽', text: 'Gol de penal' },
  'own-goal': { icon: '⚽', text: 'Gol en contra' },
  'penalty-missed': { icon: '❌', text: 'Penal errado' },
  yellow: { icon: '🟨', text: 'Amarilla' },
  red: { icon: '🟥', text: 'Roja' },
  substitution: { icon: '🔁', text: 'Cambio' },
};

function Events({ data }: { data: MatchDetail }) {
  if (data.events.length === 0 && !data.shootout) return <p className="status">Todavía no hay jugadas para mostrar.</p>;
  return (
    <>
      <ul className="events">
        {data.events.map((e) => (
          <li key={e.id} className={`side-${e.side}`}>
            <span className="event-minute">{e.minute}</span>
            <span aria-hidden>{EVENT[e.kind].icon}</span>
            <span className="event-text">
              <strong>{e.player}</strong>
              <small>
                {e.kind === 'substitution' ? `Entra por ${e.other ?? '—'}` : EVENT[e.kind].text}
                {e.kind === 'goal' && e.other && ` · asistencia de ${e.other}`}
              </small>
            </span>
          </li>
        ))}
      </ul>
      {data.shootout && (
        <>
          <h4 className="list-title">Penales</h4>
          <div className="lineups">
            {(['home', 'away'] as Side[]).map((side) => (
              <ul key={side}>
                {data.shootout![side].map((s, i) => (
                  <li key={i}>
                    <span role="img" aria-label={s.scored ? 'Convirtió' : 'Erró'}>
                      {s.scored ? '✅' : '❌'}
                    </span>{' '}
                    {s.player}
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Lineups({ lineups }: { lineups: Record<Side, Lineup> }) {
  const list = (players: Lineup['starters']) =>
    players.map((p) => (
      <li key={p.id}>
        <span className="shirt">{p.number ?? ''}</span> {p.name}
      </li>
    ));
  const sides: Side[] = ['home', 'away'];
  return (
    <>
      <h4 className="list-title">Titulares</h4>
      <div className="lineups">
        {sides.map((s) => (
          <ul key={s}>
            {lineups[s].formation && <li className="formation">{lineups[s].formation}</li>}
            {list(lineups[s].starters)}
          </ul>
        ))}
      </div>
      <h4 className="list-title">Suplentes</h4>
      <div className="lineups">
        {sides.map((s) => (
          <ul key={s}>{list(lineups[s].substitutes)}</ul>
        ))}
      </div>
    </>
  );
}

/** Antes de que empiece: cómo viene cada uno y qué pasó las últimas veces que se cruzaron. */
function Previous({ match: m, matches, teams }: { match: Match; matches: Match[]; teams: Teams }) {
  const lists = useMemo(
    () => [
      { title: 'Últimos cruces', list: headToHead(matches, m.homeId, m.awayId).slice(0, 5) },
      ...[m.homeId, m.awayId].map((t) => ({ title: `Cómo viene ${teams.get(t)?.shortName ?? t}`, list: teamAgenda(matches, t).played.slice(0, 5) })),
    ],
    [matches, m.homeId, m.awayId, teams],
  );
  return (
    <>
      {lists
        .filter((l) => l.list.length > 0)
        .map((l) => (
          <section key={l.title} className="card">
            <h3>{l.title}</h3>
            <ul className="matches is-narrow">
              {l.list.map((x) => (
                <MatchRow key={x.id} match={x} teams={teams} context={matchCompetition(x)} />
              ))}
            </ul>
          </section>
        ))}
    </>
  );
}
