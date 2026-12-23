import { useEffect, useMemo, useState } from 'react';
import type { SeasonData, Team, TeamId } from '../domain/types.ts';
import type { Goal } from '../engine/analysis.ts';
import { randomScore } from '../engine/autofill.ts';
import { buildLeagueView } from '../engine/league.ts';
import { tournamentRatings } from '../engine/model.ts';
import { hydrateAnalysis } from '../engine/precomputed.ts';
import { applyFixed, currentTournament, type FixedResults } from '../engine/simulate.ts';
import { goalOptions, type SimSectionId } from './simulator/labels.ts';
import { OddsRanking, type RankingId, type RankingOption } from './simulator/OddsRanking.tsx';
import { PlayMatches, type Draft } from './simulator/PlayMatches.tsx';
import { TeamGoal, type GoalSource } from './simulator/TeamGoal.tsx';
import { Loading } from './Loading.tsx';
import { usePrecomputed } from './usePrecomputed.ts';


// Preferencias de cada visitante (equipo elegido, resultados cargados): solo en su navegador.
function useStored<T>(key: string, initial: T): [T, (v: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // sin storage (modo privado): dura lo que dure la pestaña
    }
  }, [key, value]);
  return [value, setValue];
}

interface Props {
  seasons: SeasonData[];
  cups: SeasonData[];
  current: number;
  teams: Map<TeamId, Team>;
  /** Qué parte del simulador se ve: se elige desde el menú. */
  section: SimSectionId;
  onSection: (s: SimSectionId) => void;
}

export function Simulator({ seasons, cups, current, teams, section, onSection: setSection }: Props) {
  const season = seasons.find((s) => s.season === current)!;
  const tournamentId = currentTournament(season);
  const tournamentName = season.tournaments.find((t) => t.id === tournamentId)?.name ?? '';
  const shortName = tournamentName.replace('Torneo ', '');
  const goals = goalOptions(current, tournamentName);

  const [teamId, setTeamId] = useStored<TeamId | undefined>('simulador:equipo', undefined);
  const [storedGoal, setGoal] = useStored<Goal>('simulador:objetivo', 'libertadores');
  // Un objetivo guardado que ya no existe (por ejemplo, de una versión anterior de la página) vuelve al de por defecto.
  const goal = goals.some((g) => g.id === storedGoal) ? storedGoal : 'libertadores';
  const [ranking, setRanking] = useState<RankingId>('champion');

  const matches = season.matches;
  const pending = useMemo(() => matches.filter((m) => m.phase === 'regular' && m.status !== 'finished' && m.status !== 'cancelled'), [matches]);
  const [storedDraft, setDraft] = useStored<Draft>(`simulador:fijados:${current}`, {});
  // Descarta resultados guardados de partidos que ya se jugaron.
  const draft = useMemo(() => {
    const ids = new Set(pending.map((m) => m.id));
    return Object.fromEntries(Object.entries(storedDraft).filter(([id]) => ids.has(id)));
  }, [storedDraft, pending]);

  // Los que completó la página (no el usuario): se pueden deshacer sin tocar lo que cargó a mano.
  const [filled, setFilled] = useState<ReadonlySet<string>>(new Set());
  const fill = (ids: string[]) => {
    const wanted = new Set(ids);
    const empty = pending.filter((m) => wanted.has(m.id) && (draft[m.id]?.home === undefined || draft[m.id]?.away === undefined));
    setDraft({ ...draft, ...Object.fromEntries(empty.map((m) => [m.id, randomScore(ratings, m)])) });
    setFilled(new Set([...filled, ...empty.map((m) => m.id)]));
  };
  const undoFill = () => {
    setDraft(Object.fromEntries(Object.entries(draft).filter(([id]) => !filled.has(id))));
    setFilled(new Set());
  };
  const clearAll = () => {
    setDraft({});
    setFilled(new Set());
  };

  // Solo cuentan los partidos con los dos goles cargados. La clave estable evita recalcular las tablas por un gol a medio cargar.
  const completeKey = JSON.stringify(Object.entries(draft).filter(([, r]) => r.home !== undefined && r.away !== undefined));
  const fixed = useMemo(() => Object.fromEntries(JSON.parse(completeKey) as [string, { home: number; away: number }][]) as FixedResults, [completeKey]);
  const fixedCount = Object.keys(fixed).length;
  // Las probabilidades salen siempre de la simulación de la nube: el dispositivo no simula nada.
  // Los resultados que elige el usuario solo cambian las tablas de "Jugá los partidos".
  const { precomputed: cloud, upToDate, checked } = usePrecomputed(seasons, cups);
  const source = useMemo<GoalSource | undefined>(
    () =>
      cloud && {
        leagueTeams: cloud.teams.map((t) => t.teamId),
        allTeams: cloud.allTeams,
        analyze: (t, g) => hydrateAnalysis(cloud, t, g),
        clinched: cloud.clinched,
      },
    [cloud],
  );

  const ratings = useMemo(() => tournamentRatings(seasons, current, tournamentId ?? ''), [seasons, current, tournamentId]);
  const started = season.matches.some((m) => m.tournamentId === tournamentId && m.status === 'finished');

  const fixedView = useMemo(
    () => buildLeagueView(seasons.map((s) => (s.season === current ? { ...s, matches: applyFixed(s.matches, fixed) } : s)), current),
    [seasons, current, fixed],
  );

  if (pending.length === 0) return <p className="status">La fase regular terminó: no quedan partidos para simular.</p>;

  const label = (id: RankingId) => goals.find((g) => g.id === id)!.label;
  const rankingOptions: RankingOption[] = [
    { id: 'champion', group: `Títulos ${current}`, label: label('champion') },
    { id: 'leagueChampion', group: `Títulos ${current}`, label: 'Campeón de Liga' },
    { id: 'copaArgentina', group: `Títulos ${current}`, label: 'Copa Argentina' },
    { id: 'libertadores', group: `Copas ${current + 1}`, label: 'Libertadores' },
    { id: 'sudamericana', group: `Copas ${current + 1}`, label: 'Sudamericana' },
    { id: 'playoffs', group: tournamentName.replace('Torneo ', ''), label: 'Playoffs' },
    { id: 'relegated', group: tournamentName.replace('Torneo ', ''), label: 'Descenso' },
  ];

  return (
    <section className="card simulator">
      <div className={`sim-intro ${section === 'play' ? 'is-short' : ''}`}>
        <h3>Simulador {current}</h3>
        <p>
          Jugamos {cloud ? cloud.iterations.toLocaleString('es-AR') : 'miles de'} veces los partidos que faltan y contamos qué pasa en cada caso.{' '}
          {started
            ? `Para simularlos solo cuentan los resultados de este ${shortName}: lo que hizo cada equipo en otros torneos no suma.`
            : `Todavía no se jugó ningún partido del ${shortName}, así que todos arrancan iguales. Las chances se van a separar con los resultados.`}
        </p>
        {cloud && (
          <div className="sim-progress">
            Calculado {timeAgo(cloud.generatedAt)}
            {!upToDate && ' · hay resultados más nuevos, se actualiza en unos minutos'}
          </div>
        )}
      </div>

      {fixedCount > 0 && section !== 'play' && (
        <div className="banner">
          Estas probabilidades son las del escenario real: no tienen en cuenta los {fixedCount} resultado{fixedCount > 1 ? 's' : ''} que
          elegiste (esos se ven en las tablas de «Jugá los partidos»).{' '}
          <button className="link-button" onClick={() => setSection('play')}>
            Ver
          </button>
          <button className="link-button" onClick={clearAll}>
            Borrar
          </button>
        </div>
      )}

      <div className="sim-body">
        {section === 'play' ? (
          <PlayMatches
            pending={pending}
            draft={draft}
            onChange={(id, r) => {
              setDraft((prev) => {
                const next = { ...prev };
                if (r) next[id] = r;
                else delete next[id];
                return next;
              });
              setFilled((prev) => new Set([...prev].filter((x) => x !== id)));
            }}
            onClearAll={clearAll}
            onFill={fill}
            filled={filled.size}
            onUndoFill={undoFill}
            ratings={ratings}
            teams={teams}
            view={fixedView}
            tournamentId={tournamentId}
          />
        ) : !checked ? (
          <Loading loading label="Cargando…">
            <div className="loading-placeholder" />
          </Loading>
        ) : !cloud || !source ? (
          <p className="status">Todavía no está la simulación de la nube. Se calcula en unos minutos.</p>
        ) : (
          <>
            {section === 'goal' && (
              <TeamGoal source={source} teams={teams} goals={goals} teamId={teamId} goal={goal} onTeam={setTeamId} onGoal={setGoal} />
            )}
            {section === 'odds' && (
              <OddsRanking
                odds={cloud.teams}
                teams={teams}
                options={rankingOptions}
                selected={ranking}
                onSelect={setRanking}
                goals={goals}
                clinched={cloud.clinched}
                onTeam={(id, g) => {
                  setTeamId(id);
                  if (g) setGoal(g);
                  setSection('goal');
                }}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}

const timeAgo = (iso: string) => {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'recién';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `hace ${hours} h` : `hace ${Math.round(hours / 24)} días`;
};
