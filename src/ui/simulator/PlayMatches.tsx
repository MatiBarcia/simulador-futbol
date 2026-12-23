import { useState } from 'react';
import type { Match, Team, TeamId } from '../../domain/types.ts';
import type { LeagueView } from '../../engine/league.ts';
import { expectedGoals, outcomeProbabilities, scoreGrid, type Ratings } from '../../engine/model.ts';
import { matchDate, smallLogo } from '../format.ts';
import { promediosRules } from '../../rules/lpf.ts';
import { AnnualTable, PromediosTable, ZoneTables } from '../tables.tsx';
import { competitionName, pct } from './labels.ts';

/** Lo que el usuario va cargando: un partido cuenta como fijado recién cuando tiene los dos goles. */
export type Draft = Record<string, { home?: number; away?: number }>;

interface Props {
  pending: Match[];
  draft: Draft;
  onChange: (id: string, result: { home?: number; away?: number } | undefined) => void;
  onClearAll: () => void;
  ratings: Ratings;
  teams: Map<TeamId, Team>;
  /** Tablas con los resultados elegidos. */
  view: LeagueView;
  tournamentId: string | undefined;
}

// Resultado por defecto al tocar un botón; después se pueden cambiar los goles.
const QUICK = { home: { home: 1, away: 0 }, draw: { home: 1, away: 1 }, away: { home: 0, away: 1 } };

export function PlayMatches({ pending, draft, onChange, onClearAll, ratings, teams, view, tournamentId }: Props) {
  const chosen = Object.keys(draft).length;
  const relegated = new Set([...view.relegated.byPromedio, ...view.relegated.byAnnualTable]);
  // Por torneo y fecha: si ya está cargado el fixture del Clausura, su fecha 1 no se mezcla con la del Apertura.
  const rounds = new Map<string, Match[]>();
  for (const m of pending) {
    const key = `${m.tournamentId}:${m.round ?? 0}`;
    rounds.set(key, [...(rounds.get(key) ?? []), m]);
  }
  const firstDate = (matches: Match[]) => matches.reduce((min, m) => (m.date < min ? m.date : min), matches[0].date);
  const sorted = [...rounds].sort((a, b) => firstDate(a[1]).localeCompare(firstDate(b[1])));
  const tournaments = [...new Set(sorted.map(([, matches]) => matches[0].tournamentId))];
  // Una fecha a la vez: a principio de año faltan 30.
  const [picked, setPicked] = useState<string | undefined>();
  const [roundKey, roundMatches] = sorted.find(([key]) => key === picked) ?? sorted[0];
  const shownTournament = roundMatches[0].tournamentId;
  const zones = view.zones[shownTournament] ?? (tournamentId ? view.zones[tournamentId] : undefined);

  return (
    <>
      <div className="play-toolbar">
        <p className="note">
          Elegí quién gana cada partido (o cargá el resultado exacto) y mirá abajo cómo quedarían las posiciones, la tabla anual y los promedios.
          En cada botón, la chance de ese resultado según lo que va del torneo.
        </p>
        {chosen > 0 && (
          <button className="clear-all" onClick={onClearAll}>
            {chosen === 1 ? 'Borrar el resultado' : `Borrar los ${chosen} resultados`}
          </button>
        )}
      </div>
      {tournaments.length > 1 && (
        <div className="chips" role="radiogroup" aria-label="Torneo">
          {tournaments.map((id) => (
            <button
              key={id}
              role="radio"
              aria-checked={id === shownTournament}
              className="chip"
              onClick={() => setPicked(sorted.find(([, matches]) => matches[0].tournamentId === id)![0])}
            >
              {competitionName(id)}
            </button>
          ))}
        </div>
      )}
      <div className="rounds" role="tablist" aria-label="Fecha">
        {sorted
          .filter(([, matches]) => matches[0].tournamentId === shownTournament)
          .map(([key, matches]) => (
            <button
              key={key}
              role="tab"
              aria-selected={key === roundKey}
              className={matches.some((m) => draft[m.id]) ? 'has-picks' : undefined}
              onClick={() => setPicked(key)}
            >
              {matches[0].round ?? 0}
            </button>
          ))}
      </div>
      <h4 className="round-title">
        {competitionName(shownTournament)} · Fecha {roundMatches[0].round ?? 0}
      </h4>
      <ul className="play-list">
        {roundMatches.map((m) => (
          <PlayMatch key={m.id} match={m} result={draft[m.id]} onChange={(r) => onChange(m.id, r)} ratings={ratings} teams={teams} />
        ))}
      </ul>
      {zones && (
        <>
          <h4 className="goal-heading">Así quedarían las posiciones del {competitionName(shownTournament)}</h4>
          <ZoneTables zones={zones} teams={teams} relegated={shownTournament === 'clausura' ? relegated : new Set()} />
        </>
      )}
      <h4 className="goal-heading">Así quedaría la tabla anual</h4>
      <AnnualTable view={view} teams={teams} />
      <h4 className="goal-heading">Así quedarían los promedios {view.season}</h4>
      <section className="card">
        <PromediosTable rows={view.promedios} seasons={promediosRules(view.season).seasons} teams={teams} relegated={new Set(view.relegated.byPromedio)} />
      </section>
    </>
  );
}

function PlayMatch({ match: m, result, onChange, ratings, teams }: {
  match: Match;
  result: { home?: number; away?: number } | undefined;
  onChange: (r: { home?: number; away?: number } | undefined) => void;
  ratings: Ratings;
  teams: Map<TeamId, Team>;
}) {
  const [lh, la] = expectedGoals(ratings, m.homeId, m.awayId);
  const p = outcomeProbabilities(scoreGrid(lh, la, ratings.rho));
  const complete = result?.home !== undefined && result?.away !== undefined;
  const picked = complete ? (result.home! > result.away! ? 'home' : result.home === result.away ? 'draw' : 'away') : undefined;
  const home = teams.get(m.homeId);
  const away = teams.get(m.awayId);
  const choices = [
    { id: 'home' as const, label: home?.shortName ?? m.homeId, logo: home?.logoUrl, p: p.home },
    { id: 'draw' as const, label: 'Empate', logo: undefined, p: p.draw },
    { id: 'away' as const, label: away?.shortName ?? m.awayId, logo: away?.logoUrl, p: p.away },
  ];
  const setGoals = (side: 'home' | 'away', v: string) => {
    const goals = v === '' ? undefined : Math.max(0, Math.min(20, Math.trunc(Number(v))));
    const next = { ...result, [side]: goals };
    onChange(next.home === undefined && next.away === undefined ? undefined : next);
  };

  return (
    <li className={`play ${complete ? 'is-fixed' : ''}`}>
      <div className="play-head">
        <span>{matchDate(m)}</span>
        {result && (
          <button className="link-button" onClick={() => onChange(undefined)}>
            Quitar
          </button>
        )}
      </div>
      <div className="play-choices" role="radiogroup" aria-label={`${home?.name} vs ${away?.name}`}>
        {choices.map((c) => (
          <button
            key={c.id}
            role="radio"
            aria-checked={picked === c.id}
            className={`play-choice choice-${c.id}`}
            onClick={() => onChange(picked === c.id ? undefined : QUICK[c.id])}
          >
            {c.logo && <img src={smallLogo(c.logo)} alt="" width={18} height={18} />}
            <span className="play-label">{c.label}</span>
            <span className="play-prob">{pct(c.p)}</span>
          </button>
        ))}
      </div>
      {result && (
        <div className="play-score">
          <span>Resultado:</span>
          <input type="number" inputMode="numeric" min={0} max={20} value={result.home ?? ''} onChange={(e) => setGoals('home', e.target.value)} aria-label={`Goles de ${home?.name}`} />
          <span>-</span>
          <input type="number" inputMode="numeric" min={0} max={20} value={result.away ?? ''} onChange={(e) => setGoals('away', e.target.value)} aria-label={`Goles de ${away?.name}`} />
        </div>
      )}
    </li>
  );
}
