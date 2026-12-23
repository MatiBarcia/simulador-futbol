import { useMemo, useState } from 'react';
import type { Match, SeasonData, Team, TeamId } from '../domain/types.ts';
import { teamAgenda } from '../engine/agenda.ts';
import type { LeagueView } from '../engine/league.ts';
import { truncate } from '../engine/promedios.ts';
import type { SimulationScope } from '../engine/scope.ts';
import { bigLogo } from './format.ts';
import { MatchRow } from './MatchRow.tsx';
import { go } from './route.ts';
import { competitionName, matchCompetition, pctFine } from './simulator/labels.ts';
import { usePrecomputed } from './usePrecomputed.ts';

interface Props {
  teamId: TeamId;
  teams: Map<TeamId, Team>;
  matches: Match[];
  season: SeasonData;
  view: LeagueView;
  scope: SimulationScope;
}

/** Página de un equipo: cómo está en las tablas, sus chances y sus partidos. */
export function TeamPage({ teamId, teams, matches, season, view, scope }: Props) {
  const { precomputed } = usePrecomputed(scope.seasons, scope.cups);
  const agenda = useMemo(() => teamAgenda(matches, teamId), [matches, teamId]);
  const team = teams.get(teamId);
  if (!team) return <p className="status">No encontramos ese equipo.</p>;

  const facts: { label: string; value: string; href: string }[] = [];
  for (const [tournamentId, zones] of Object.entries(view.zones)) {
    const zone = zones.find((z) => z.rows.some((r) => r.teamId === teamId));
    const row = zone?.rows.find((r) => r.teamId === teamId);
    if (row) facts.push({ label: `${competitionName(tournamentId)} ${season.season}${zone!.group ? ` · Zona ${zone!.group}` : ''}`, value: `${row.position}°`, href: `#zonas/${tournamentId}` });
  }
  const annual = view.annual.find((r) => r.teamId === teamId);
  if (annual) facts.push({ label: `Tabla anual ${season.season}`, value: `${annual.position}°`, href: `#anual/${season.season}` });
  const promedio = view.promedios.find((r) => r.teamId === teamId);
  if (promedio) facts.push({ label: `Promedio ${season.season}`, value: truncate(promedio.average, 3), href: `#promedios/${season.season}` });

  const odds = precomputed?.teams.find((t) => t.teamId === teamId);
  const tournament = precomputed && competitionName(precomputed.tournamentId);
  const year = scope.current;
  const chances = odds && [
    { label: `Campeón del ${tournament}`, p: odds.champion },
    { label: `Campeón de Liga ${year}`, p: odds.leagueChampion },
    { label: `Copa Argentina ${year}`, p: odds.copaArgentina },
    { label: `Playoffs del ${tournament}`, p: odds.playoffs },
    { label: `Libertadores ${year + 1}`, p: odds.libertadores },
    { label: `Sudamericana ${year + 1}`, p: odds.sudamericana },
    { label: 'Descenso', p: odds.relegated, bad: true },
  ];

  const openGoal = () => {
    try {
      localStorage.setItem('simulador:equipo', JSON.stringify(teamId));
    } catch {
      // sin storage (modo privado): lo elige a mano en el Simulador
    }
    go('simulador', 'goal');
  };

  return (
    <>
      <section className="card team-head">
        {team.logoUrl && <img src={bigLogo(team.logoUrl)} alt="" width={64} height={64} />}
        <h2>{team.name}</h2>
      </section>
      {facts.length > 0 && (
        <div className="team-facts">
          {facts.map((f) => (
            <a key={f.label} href={f.href}>
              <strong>{f.value}</strong>
              <span>{f.label}</span>
            </a>
          ))}
        </div>
      )}
      <div className="columns">
        {chances && (
          <section className="card">
            <h3>Sus chances</h3>
            <ul className="chances">
              {chances.map((c) => (
                <li key={c.label}>
                  <span>{c.label}</span>
                  <strong>{pctFine(c.p)}</strong>
                  <span className="bar-track">
                    <span className={`bar ${c.bad ? 'bar-bad' : ''}`} style={{ width: `${c.p * 100}%` }} />
                  </span>
                </li>
              ))}
            </ul>
            <button type="button" className="show-more" onClick={openGoal}>
              ¿Qué necesita para lograrlo?
            </button>
          </section>
        )}
        <div>
          <MatchList title="Próximos partidos" matches={agenda.upcoming} teams={teams} empty="No tiene partidos programados." />
          <MatchList title="Últimos partidos" matches={agenda.played} teams={teams} empty="Todavía no jugó." />
        </div>
      </div>
    </>
  );
}

const STEP = 5;

function MatchList({ title, matches, teams, empty }: { title: string; matches: Match[]; teams: Map<TeamId, Team>; empty: string }) {
  const [shown, setShown] = useState(STEP);
  return (
    <section className="card">
      <h3>{title}</h3>
      {matches.length === 0 ? (
        <p className="note">{empty}</p>
      ) : (
        <ul className="matches is-narrow">
          {matches.slice(0, shown).map((m) => (
            <MatchRow key={m.id} match={m} teams={teams} context={matchCompetition(m)} />
          ))}
        </ul>
      )}
      {matches.length > shown && (
        <button type="button" className="show-more" onClick={() => setShown((n) => n + 10)}>
          Mostrar más
        </button>
      )}
    </section>
  );
}
