import { useMemo, useState } from 'react';
import type { SeasonData, Team, TeamId } from '../domain/types.ts';
import { leaders, type SeasonGoals } from '../engine/scorers.ts';
import { smallLogo } from './format.ts';
import { Segmented } from './Segmented.tsx';
import { teamHref } from './route.ts';
import { getJson } from './useLeagueData.ts';
import { useRemote } from './useRemote.ts';

const SHOWN = 20;

/** Goleadores y asistidores de un torneo, o de todo el año si no se pasa `tournamentId`. */
export function Leaders({ season, tournamentId, title, teams }: { season: SeasonData; tournamentId?: string; title: string; teams: Map<TeamId, Team> }) {
  const goals = useRemote(`goles-${season.season}`, () => getJson(`lpf/goles-${season.season}.json`) as Promise<SeasonGoals>);
  const [kind, setKind] = useState<'goals' | 'assists'>('goals');
  const [all, setAll] = useState(false);
  const data = goals.status === 'ready' ? goals.data : undefined;
  const rows = useMemo(
    () => (data ? leaders(data, season.matches.filter((m) => !tournamentId || m.tournamentId === tournamentId), kind) : []),
    [data, season, tournamentId, kind],
  );
  if (goals.status === 'loading') return <p className="status">Cargando goleadores…</p>;
  if (goals.status === 'error') return <p className="status">No se pudieron cargar los goleadores. Probá de nuevo en un rato.</p>;
  // Los empatados comparten puesto.
  const position = (value: number) => rows.findIndex((r) => r.value === value) + 1;
  return (
    <section className="card">
      <h3>Goleadores {title}</h3>
      <div className="card-tools">
        <Segmented
          label="Qué se muestra"
          options={[
            { id: 'goals', label: 'Goles' },
            { id: 'assists', label: 'Asistencias' },
          ]}
          value={kind}
          onChange={setKind}
        />
      </div>
      {rows.length === 0 ? (
        <p className="status">Todavía no hay goles en este torneo.</p>
      ) : (
        <ol className="leaders">
          {rows.slice(0, all ? undefined : SHOWN).map((r) => {
            const team = teams.get(r.teamId);
            return (
              <li key={r.playerId}>
                <span className="leader-pos">{position(r.value)}</span>
                <a href={teamHref(r.teamId)}>
                  {team?.logoUrl ? <img src={smallLogo(team.logoUrl)} alt="" width={24} height={24} loading="lazy" /> : <span className="logo-placeholder" />}
                  <span className="leader-name">
                    <strong>{r.player}</strong>
                    <small>
                      {team?.shortName ?? r.teamId}
                      {r.penalties > 0 && ` · ${r.penalties} de penal`}
                    </small>
                  </span>
                </a>
                <strong className="leader-value">{r.value}</strong>
              </li>
            );
          })}
        </ol>
      )}
      {!all && rows.length > SHOWN && (
        <button type="button" className="show-more" onClick={() => setAll(true)}>
          Mostrar todos ({rows.length})
        </button>
      )}
    </section>
  );
}
