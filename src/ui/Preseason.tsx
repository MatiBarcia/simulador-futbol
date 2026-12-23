// La temporada que viene, antes de que empiece: los 30 equipos en cero.
import type { Team, TeamId } from '../domain/types.ts';
import type { NextSeason } from '../engine/league.ts';
import { TeamCell } from './TeamCell.tsx';

export function PreseasonTable({ next, teams, title, hasFixture }: { next: NextSeason; teams: Map<TeamId, Team>; title: string; hasFixture: boolean }) {
  const name = (id: TeamId) => teams.get(id)?.name ?? id;
  const rows: Team[] = [
    ...next.teams.map((id) => teams.get(id) ?? { id, name: id, shortName: id }),
    ...next.pendingPromoted,
  ].sort((a, b) => a.name.localeCompare(b.name));
  const promoted = new Set<TeamId>([...next.promoted, ...next.pendingPromoted.map((t) => t.id)]);
  const goingDown = [...next.relegated.byPromedio.map((id) => `${name(id)} (por promedio)`), ...next.relegated.byAnnualTable.map((id) => `${name(id)} (por tabla anual)`)];
  const promotedNames = [...next.promoted.map(name), ...next.pendingPromoted.map((t) => `el ganador de ${t.name.replace(' o ', ' – ')}`)];

  return (
    <section className="card">
      <h3>{title}</h3>
      <p className="note">
        Todavía no se jugó ningún partido de {next.season}
        {!hasFixture && ' y el fixture no está publicado'}: así arrancan los {rows.length} equipos.{' '}
        {hasFixture ? <a href="#fixture">Ver el fixture</a> : 'Cuando salga el fixture, esta tabla se completa sola.'}
      </p>
      <ul className="facts">
        <li>
          {next.relegationDecided ? 'Descendieron' : 'Hoy descenderían'}: {goingDown.join(' y ')}.
        </li>
        {promotedNames.length > 0 && <li>Ascienden de la Primera Nacional: {promotedNames.join(' y ')}.</li>}
        <li>Desde {next.season} no hay zonas: una sola tabla de 30, y los 16 mejores juegan los playoffs.</li>
      </ul>
      <table className="standings">
        <thead>
          <tr>
            <th className="team-col">Equipo</th>
            <th>Pts</th>
            <th>PJ</th>
            <th className="wide">G</th>
            <th className="wide">E</th>
            <th className="wide">P</th>
            <th className="wide">Goles</th>
            <th>Dif</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id}>
              <td className="team-col">
                <TeamCell link team={t} tag={promoted.has(t.id) ? 'ascendido' : undefined} />
              </td>
              <td className="pts">0</td>
              <td>0</td>
              <td className="wide">0</td>
              <td className="wide">0</td>
              <td className="wide">0</td>
              <td className="wide">0:0</td>
              <td>0</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
