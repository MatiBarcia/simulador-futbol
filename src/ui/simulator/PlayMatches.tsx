import { useEffect, useRef, useState } from 'react';
import type { Match, Team, TeamId } from '../../domain/types.ts';
import type { LeagueView } from '../../engine/league.ts';
import { expectedGoals, outcomeProbabilities, scoreGrid, type Ratings } from '../../engine/model.ts';
import { truncate } from '../../engine/promedios.ts';
import { matchDate, smallLogo } from '../format.ts';
import { promediosRules } from '../../rules/lpf.ts';
import { Segmented } from '../Segmented.tsx';
import { drawTable, shareOrDownload, type ImageTable } from '../shareImage.ts';
import { AnnualTable, PromediosTable, ZoneTables } from '../tables.tsx';
import { competitionName, pct } from './labels.ts';

/** Lo que el usuario va cargando: un partido cuenta como fijado recién cuando tiene los dos goles. */
export type Draft = Record<string, { home?: number; away?: number }>;

interface Props {
  pending: Match[];
  draft: Draft;
  onChange: (id: string, result: { home?: number; away?: number } | undefined) => void;
  onClearAll: () => void;
  /** Completa con un resultado posible los partidos que no tienen (sin tocar los cargados). */
  onFill: (ids: string[]) => void;
  /** Cuántos completó la página, para poder deshacerlo. */
  filled: number;
  onUndoFill: () => void;
  ratings: Ratings;
  teams: Map<TeamId, Team>;
  /** Tablas con los resultados elegidos. */
  view: LeagueView;
  tournamentId: string | undefined;
}

// Resultado por defecto al tocar un botón; después se pueden cambiar los goles.
const QUICK = { home: { home: 1, away: 0 }, draw: { home: 1, away: 1 }, away: { home: 0, away: 1 } };

type TableId = 'zones' | 'annual' | 'promedios';

export function PlayMatches({ pending, draft, onChange, onClearAll, onFill, filled, onUndoFill, ratings, teams, view, tournamentId }: Props) {
  const isComplete = (m: Match) => draft[m.id]?.home !== undefined && draft[m.id]?.away !== undefined;
  const chosen = pending.filter(isComplete).length;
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
  const round = roundMatches[0].round ?? 0;
  const tournamentRounds = sorted.filter(([, matches]) => matches[0].tournamentId === shownTournament);
  const nextRound = tournamentRounds[tournamentRounds.findIndex(([key]) => key === roundKey) + 1];
  const tournamentMatches = tournamentRounds.flatMap(([, matches]) => matches);

  // En el celular se ve una cosa por vez (los partidos o la tabla); en pantallas anchas, las dos.
  const [pane, setPane] = useState<'matches' | 'table'>('matches');
  const [table, setTable] = useState<TableId>('zones');
  const top = useRef<HTMLDivElement>(null);
  const roundsRow = useRef<HTMLDivElement>(null);
  const toTop = () => requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' }));
  const pickRound = (key: string) => {
    setPicked(key);
    if (top.current && top.current.getBoundingClientRect().top < 0) toTop();
  };
  // Que la fecha elegida quede a la vista en la tira.
  useEffect(() => {
    const row = roundsRow.current;
    const button = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (row && button) row.scrollLeft = button.offsetLeft - row.offsetLeft - row.clientWidth / 2 + button.clientWidth / 2;
  }, [roundKey, pane]);

  const [sharing, setSharing] = useState<'no' | 'working' | 'failed'>('no');
  const share = async () => {
    setSharing('working');
    try {
      const image = imageOf(table, { zones: zones ?? [], view, relegated, tournament: competitionName(shownTournament), chosen });
      await shareOrDownload(await drawTable(image, teams), 'mi-simulacion.png');
      setSharing('no');
    } catch {
      setSharing('failed');
    }
  };

  return (
    <div className={`play-panes show-${pane}`} ref={top}>
      <div className="play-pane pane-matches">
        {tournaments.length > 1 && (
          <Segmented
            label="Torneo"
            options={tournaments.map((id) => ({ id, label: competitionName(id) }))}
            value={shownTournament}
            onChange={(id) => pickRound(sorted.find(([, matches]) => matches[0].tournamentId === id)![0])}
          />
        )}
        <div className="rounds" role="tablist" aria-label="Fecha" ref={roundsRow}>
          {tournamentRounds.map(([key, matches]) => (
            <button key={key} role="tab" aria-selected={key === roundKey} className={matches.some((m) => draft[m.id]) ? 'has-picks' : undefined} onClick={() => pickRound(key)}>
              {matches[0].round ?? 0}
            </button>
          ))}
        </div>
        <div className="round-bar">
          <h4 className="round-title">
            Fecha {round} · {roundMatches.filter(isComplete).length} de {roundMatches.length}
          </h4>
          {!roundMatches.every(isComplete) && (
            <button type="button" className="tool-button" onClick={() => onFill(roundMatches.map((m) => m.id))}>
              Completar fecha
            </button>
          )}
        </div>
        <ul className="play-list">
          {roundMatches.map((m) => (
            <PlayMatch key={m.id} match={m} result={draft[m.id]} onChange={(r) => onChange(m.id, r)} ratings={ratings} teams={teams} />
          ))}
        </ul>
        {nextRound && (
          <button type="button" className="show-more" onClick={() => pickRound(nextRound[0])}>
            Seguir con la fecha {nextRound[1][0].round}
          </button>
        )}
        <div className="play-actions">
          {!tournamentMatches.every(isComplete) && (
            <button type="button" className="tool-button" onClick={() => onFill(tournamentMatches.map((m) => m.id))}>
              Completar todo el {competitionName(shownTournament)}
            </button>
          )}
          {filled > 0 && (
            <button type="button" className="tool-button" onClick={onUndoFill}>
              Deshacer lo completado
            </button>
          )}
          {chosen > 0 && (
            <button type="button" className="tool-button is-danger" onClick={onClearAll}>
              {chosen === 1 ? 'Borrar el resultado' : `Borrar los ${chosen} resultados`}
            </button>
          )}
        </div>
        <p className="note">
          Tocá quién gana cada partido o cargá los goles. El porcentaje es la chance de ese resultado según lo que va del torneo, y es la que usa «Completar»
          para sortear.
        </p>
      </div>

      <div className="play-pane pane-table">
        <Segmented
          label="Tabla"
          options={[
            { id: 'zones', label: competitionName(shownTournament) },
            { id: 'annual', label: 'Anual' },
            { id: 'promedios', label: 'Promedios' },
          ]}
          value={table}
          onChange={setTable}
        />
        <div className="round-bar">
          <h4 className="round-title">{chosen === 0 ? 'Sin resultados cargados' : chosen === 1 ? 'Con tu resultado' : `Con tus ${chosen} resultados`}</h4>
          <button type="button" className="tool-button" disabled={sharing === 'working'} onClick={() => void share()}>
            {sharing === 'working' ? 'Creando imagen…' : 'Compartir imagen'}
          </button>
        </div>
        {sharing === 'failed' && <p className="note">No se pudo crear la imagen. Probá de nuevo.</p>}
        {table === 'zones' && zones && <ZoneTables zones={zones} teams={teams} relegated={shownTournament === 'clausura' ? relegated : new Set()} />}
        {table === 'annual' && <AnnualTable view={view} teams={teams} />}
        {table === 'promedios' && (
          <section className="card">
            <h3>Promedios {view.season}</h3>
            <PromediosTable rows={view.promedios} seasons={promediosRules(view.season).seasons} teams={teams} relegated={new Set(view.relegated.byPromedio)} />
          </section>
        )}
      </div>

      <div className="pane-switch">
        <Segmented
          label="Qué se ve"
          options={[
            { id: 'matches', label: 'Partidos' },
            { id: 'table', label: chosen > 0 ? `Tabla (${chosen})` : 'Tabla' },
          ]}
          value={pane}
          onChange={(p) => {
            setPane(p);
            toTop();
          }}
        />
      </div>
    </div>
  );
}

function imageOf(
  table: TableId,
  { zones, view, relegated, tournament, chosen }: { zones: LeagueView['zones'][string]; view: LeagueView; relegated: Set<TeamId>; tournament: string; chosen: number },
): ImageTable {
  const sign = (n: number) => (n > 0 ? `+${n}` : String(n));
  const subtitle = chosen > 0 ? 'Así queda con mis resultados' : 'Simulador Liga Profesional';
  if (table === 'promedios') {
    const down = new Set(view.relegated.byPromedio);
    return {
      title: `Promedios ${view.season}`,
      subtitle,
      columns: ['Prom.', 'Pts', 'PJ'],
      rows: view.promedios.map((r) => ({ teamId: r.teamId, values: [truncate(r.average, 3), String(r.points), String(r.played)], tone: down.has(r.teamId) ? 'bad' : undefined })),
    };
  }
  const values = (r: LeagueView['annual'][number]) => [String(r.points), String(r.played), sign(r.goalDiff)];
  if (table === 'annual') {
    return {
      title: `Tabla anual ${view.season}`,
      subtitle,
      columns: ['Pts', 'PJ', 'Dif'],
      rows: view.annual.map((r) => ({ teamId: r.teamId, values: values(r), tone: relegated.has(r.teamId) ? 'bad' : r.position === 1 ? 'leader' : undefined })),
    };
  }
  return {
    title: `${tournament} ${view.season}`,
    subtitle,
    columns: ['Pts', 'PJ', 'Dif'],
    rows: zones.flatMap((z) => z.rows.map((r) => ({ teamId: r.teamId, values: values(r), tone: z.playoffs.has(r.teamId) ? ('good' as const) : undefined }))),
  };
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
