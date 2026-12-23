import { useEffect, useMemo } from 'react';
import type { SeasonData, Team, TeamId } from '../domain/types.ts';
import { buildLeagueView, nextSeason, type LeagueView } from '../engine/league.ts';
import { truncate } from '../engine/promedios.ts';
import { FIRST_RECOPA, promediosRules, seasonRules } from '../rules/lpf.ts';
import { Copas } from './Copas.tsx';
import { Fixture } from './Fixture.tsx';
import { Home } from './Home.tsx';
import { Leaders } from './Leaders.tsx';
import { Loading } from './Loading.tsx';
import { MatchPage } from './MatchPage.tsx';
import { MobileNav } from './MobileNav.tsx';
import { PreseasonTable } from './Preseason.tsx';
import { go, TABS, useHashRoute, type PageId, type TabId } from './route.ts';
import { SIM_SECTIONS } from './simulator/labels.ts';
import { Simulator } from './Simulator.tsx';
import { AnnualTable, PromediosTable, ZoneTables } from './tables.tsx';
import { NavIcon } from './NavIcon.tsx';
import { TeamPage } from './TeamPage.tsx';
import { ThemeSwitch } from './ThemeSwitch.tsx';
import { useLastCheck } from './useLastCheck.ts';
import { useLeagueData } from './useLeagueData.ts';
import { goalsSeason } from '../engine/scorers.ts';
import { currentTournament } from '../engine/simulate.ts';
import { seasonOver, simulationScope, type SimulationScope } from '../engine/scope.ts';

/** Una sub-opción de una sección (un torneo, un año...): se elige desde el desplegable del menú. */
interface SubItem {
  id: string;
  label: string;
}

const shortName = (season: SeasonData, id: string) => (season.tournaments.find((t) => t.id === id)?.name ?? id).replace(/^Torneo /, '');

interface SubMenu {
  items: SubItem[];
  /** La que se muestra si no se eligió ninguna. */
  fallback?: string;
}

/** Sub-opción de Posiciones para la temporada que viene. */
const NEXT = 'proxima';

/** Sub-opción de Fixture para un torneo de la temporada que viene. */
const nextId = (id: string) => `${id}-${NEXT}`;

/** Sub-opción de Goleadores para todos los torneos del año juntos. */
const WHOLE_YEAR = 'todo';

/** La temporada cuyos goleadores se muestran. */
const withGoals = (seasons: SeasonData[], season: SeasonData) => seasons.find((s) => s.season === goalsSeason(season)) ?? season;

/** Las sub-opciones de cada sección. */
function subMenus(seasons: SeasonData[], current: number, simulated: number, next?: SeasonData): Record<TabId, SubMenu> {
  const season = seasons.find((s) => s.season === current);
  if (!season) return Object.fromEntries(TABS.map((t) => [t.id, { items: [] }])) as unknown as Record<TabId, SubMenu>;
  const rules = seasonRules(current);
  const withRegular = rules.zoneTournaments.filter((id) => season.matches.some((m) => m.tournamentId === id && m.phase === 'regular'));
  const withMatches = season.tournaments.filter((t) => season.matches.some((m) => m.tournamentId === t.id)).map((t) => t.id);
  // Torneos en orden; se abre el que se está jugando.
  const playing = currentTournament(season);
  const scored = withGoals(seasons, season);
  const scoredIds = scored.tournaments.map((t) => t.id).filter((id) => scored.matches.some((m) => m.tournamentId === id && m.status === 'finished'));
  const goleadores: SubMenu = {
    items: scoredIds.map((id) => ({ id, label: `${shortName(scored, id)} ${scored.season}` })),
    fallback: scoredIds.at(-1),
  };
  if (scoredIds.length > 1) goleadores.items.push({ id: WHOLE_YEAR, label: `Todo ${scored.season}` });
  const tournaments = (ids: string[]): SubMenu => ({
    items: ids.map((id) => ({ id, label: `${shortName(season, id)} ${current}` })),
    fallback: playing && ids.includes(playing) ? playing : ids.at(-1),
  });
  const list = (items: SubItem[]): SubMenu => ({ items, fallback: items[0]?.id });
  // La temporada que viene, mientras no haya datos suyos: se muestra en cero (ver PreseasonTable).
  const hasNext = seasons.some((s) => s.season === current + 1);
  const zonas = tournaments(withRegular);
  if (!hasNext) zonas.items.push({ id: NEXT, label: `Apertura ${current + 1}` });
  const fixture = tournaments(withMatches);
  if (next) {
    const items = next.tournaments.map((t) => ({ id: nextId(t.id), label: `${shortName(next, t.id)} ${next.season}` }));
    fixture.items.push(...items);
    // Terminada la temporada, lo que interesa es la que viene.
    if (items.length && seasonOver(season)) fixture.fallback = items[0].id;
  }
  return {
    inicio: list([]),
    goleadores,
    zonas,
    anual: hasNext ? list([]) : list([current, current + 1].map((y) => ({ id: String(y), label: `Tabla anual ${y}` }))),
    promedios: list([current, current + 1].map((y) => ({ id: String(y), label: `Promedios ${y}` }))),
    fixture,
    // La Recopa del año que se simula, si ya existía, y las dos que siguen.
    copas: list([simulated, simulated + 1, simulated + 2].filter((y) => y >= FIRST_RECOPA).map((y) => ({ id: String(y), label: `Recopa ${y}` }))),
    simulador: list(SIM_SECTIONS.map((s) => ({ id: s.id, label: s.label }))),
  };
}

export function App() {
  const data = useLeagueData();
  const route = useHashRoute();
  const seasons = data.status === 'ready' ? data.seasons : undefined;
  const current = data.status === 'ready' ? data.current : undefined;
  const cups = data.status === 'ready' ? data.cups : undefined;
  const next = data.status === 'ready' ? data.next : undefined;
  // Las Copas y el Simulador pasan a la temporada que viene apenas termina la actual.
  const scope = useMemo(() => (seasons && cups && current ? simulationScope({ seasons, cups, current, next }) : undefined), [seasons, cups, current, next]);
  const menus = useMemo(() => (seasons && current && scope ? subMenus(seasons, current, scope.current, next?.season) : undefined), [seasons, current, scope, next]);
  // La página de un equipo o de un partido no es una sección del menú.
  const tab = TABS.find((t) => t.id === route.page);
  const menu = tab && menus?.[tab.id];
  const tabSubs = menu?.items ?? [];
  const sub = tabSubs.find((s) => s.id === route.sub) ?? tabSubs.find((s) => s.id === menu?.fallback);

  // Las sub-opciones se deslizan de costado en el celular: que la elegida quede a la vista.
  useEffect(() => {
    const row = document.querySelector<HTMLElement>('.subnav');
    const active = row?.querySelector<HTMLElement>('[aria-current]');
    if (row && active) row.scrollLeft = active.offsetLeft - row.clientWidth / 2 + active.clientWidth / 2;
  }, [tab?.id, sub?.id]);

  const subLinks = (tabId: TabId, items: SubItem[]) =>
    items.map((s) => (
      <a key={s.id} href={`#${tabId}/${encodeURIComponent(s.id)}`} aria-current={tabId === tab?.id && s.id === sub?.id ? 'page' : undefined}>
        {s.label}
      </a>
    ));

  return (
    <div className="app">
      <header className="header">
        <div className="header-inner">
          <h1>
            <span className="ball" aria-hidden="true">
              ⚽
            </span>
            <a href="#inicio">
              Simulador <span>Liga Profesional</span>
            </a>
          </h1>
          <ThemeSwitch />
        </div>
      </header>
      <div className="layout">
        {/* En pantallas anchas es un menú a la izquierda, con las sub-opciones de la sección abierta desplegadas debajo.
            En el celular las secciones van en una barra fija abajo (MobileNav) y arriba quedan solo las sub-opciones. */}
        <div className={`nav-bar ${tabSubs.length > 1 ? '' : 'no-subs'}`}>
          <nav className="sidenav" aria-label="Secciones">
            {TABS.map((t) => {
              const items = menus?.[t.id].items ?? [];
              const open = t.id === route.page;
              return (
                <div key={t.id} className="sidenav-item">
                  <a
                    href={`#${t.id}`}
                    aria-current={open && items.length === 0 ? 'page' : undefined}
                    aria-expanded={items.length > 1 ? open : undefined}
                    className={open ? 'is-active' : undefined}
                  >
                    <NavIcon id={t.id} />
                    {t.label}
                    {items.length > 1 && <span className="chevron" aria-hidden="true" />}
                  </a>
                  {open && items.length > 1 && <div className="sidenav-sub">{subLinks(t.id, items)}</div>}
                </div>
              );
            })}
          </nav>
          {tab && tabSubs.length > 1 && (
            <nav className="subnav" aria-label={tab.label}>
              {subLinks(tab.id, tabSubs)}
            </nav>
          )}
        </div>
        <main className="main">
          {data.status === 'loading' && (
            <Loading loading label="Cargando datos…">
              <div className="loading-placeholder" />
            </Loading>
          )}
          {data.status === 'error' && <p className="status error">No se pudieron cargar los datos: {data.message}</p>}
          {data.status === 'ready' && scope && (
            <Content
              page={route.page}
              sub={tab ? sub?.id : route.sub}
              seasons={data.seasons}
              cups={data.cups}
              current={data.current}
              next={data.next}
              scope={scope}
              publishedAt={data.publishedAt}
              liveAt={data.liveAt}
            />
          )}
        </main>
      </div>
      <MobileNav page={route.page} />
    </div>
  );
}

function Content({ page: tab, sub, seasons, cups, current, next: nextData, scope, publishedAt, liveAt }: {
  page: PageId;
  sub?: string;
  seasons: SeasonData[];
  cups: SeasonData[];
  current: number;
  next?: { season: SeasonData; cups: SeasonData[] };
  /** La temporada que se simula (la actual, o la que viene si la actual ya terminó). */
  scope: SimulationScope;
  publishedAt: string;
  liveAt?: string;
}) {
  const next = nextData?.season;
  const view = useMemo(() => buildLeagueView(seasons, current), [seasons, current]);
  const teams = useMemo(() => {
    const map = new Map<TeamId, Team>();
    for (const s of [...(nextData?.cups ?? []), ...cups, ...(nextData ? [nextData.season] : []), ...[...seasons].sort((a, b) => a.season - b.season)]) for (const t of s.teams) map.set(t.id, t);
    return map;
  }, [seasons, cups, nextData]);
  const matches = useMemo(
    () => [...seasons, ...cups, ...(nextData ? [nextData.season, ...nextData.cups] : [])].flatMap((s) => s.matches),
    [seasons, cups, nextData],
  );
  const season = seasons.find((s) => s.season === current)!;
  const scorers = withGoals(seasons, season);
  const relegated = new Set([...view.relegated.byPromedio, ...view.relegated.byAnnualTable]);
  const nextTournament = next?.tournaments.find((t) => nextId(t.id) === sub);

  return (
    <>
      {tab === 'inicio' && <Home matches={matches} teams={teams} />}
      {tab === 'goleadores' && (
        <Leaders
          key={sub}
          season={scorers}
          tournamentId={sub === WHOLE_YEAR ? undefined : sub}
          title={sub && sub !== WHOLE_YEAR ? `${shortName(scorers, sub)} ${scorers.season}` : String(scorers.season)}
          teams={teams}
        />
      )}
      {tab === 'equipo' && <TeamPage key={sub} teamId={sub ?? ''} teams={teams} matches={matches} season={season} view={view} scope={scope} />}
      {tab === 'partido' && <MatchPage matchId={sub ?? ''} matches={matches} teams={teams} />}
      {tab === 'zonas' &&
        (sub === NEXT ? (
          <PreseasonTable next={nextSeason(season, view)} teams={teams} title={`Apertura ${current + 1}`} hasFixture={next !== undefined} />
        ) : (
          <ZonesTab view={view} season={season} tournamentId={sub} teams={teams} relegated={relegated} />
        ))}
      {tab === 'anual' &&
        (Number(sub) > current ? (
          <PreseasonTable next={nextSeason(season, view)} teams={teams} title={`Tabla anual ${current + 1}`} hasFixture={next !== undefined} />
        ) : (
          <AnnualTable view={view} teams={teams} />
        ))}
      {tab === 'promedios' && (Number(sub) > view.season ? <NextPromedios view={view} teams={teams} /> : <CurrentPromedios view={view} teams={teams} />)}
      {tab === 'fixture' &&
        sub &&
        (next && nextTournament ? (
          <Fixture key={sub} season={next} tournamentId={nextTournament.id} teams={teams} />
        ) : (
          <Fixture key={sub} season={season} tournamentId={sub} zones={view.zones[sub]} teams={teams} />
        ))}
      {tab === 'copas' && <Copas seasons={scope.seasons} cups={scope.cups} current={scope.current} year={Number(sub) || scope.current + 1} teams={teams} />}
      {tab === 'simulador' && (
        <Simulator
          seasons={scope.seasons}
          cups={scope.cups}
          current={scope.current}
          teams={teams}
          section={SIM_SECTIONS.find((s) => s.id === sub)?.id ?? 'goal'}
          onSection={(s) => go('simulador', s)}
        />
      )}
      <Updated publishedAt={publishedAt} liveAt={liveAt} />
    </>
  );
}

function ZonesTab({ view, season, tournamentId, teams, relegated }: {
  view: LeagueView;
  season: SeasonData;
  tournamentId?: string;
  teams: Map<TeamId, Team>;
  relegated: Set<TeamId>;
}) {
  const zones = tournamentId ? view.zones[tournamentId] : undefined;
  if (!tournamentId || !zones) return <p className="status">Todavía no hay tablas.</p>;
  return (
    <>
      <h2 className="page-title">
        {shortName(season, tournamentId)} {view.season}
      </h2>
      <ZoneTables zones={zones} teams={teams} relegated={tournamentId === 'clausura' ? relegated : new Set()} />
    </>
  );
}

function CurrentPromedios({ view, teams }: { view: LeagueView; teams: Map<TeamId, Team> }) {
  const { seasons } = promediosRules(view.season);
  return (
    <section className="card">
      <h3>Promedios {view.season}</h3>
      <p className="note">
        Puntos ÷ partidos de la fase regular de {seasons.join(', ')}. Desciende el último. Los recién ascendidos promedian solo lo que
        jugaron en Primera. Se publica truncado a 3 decimales.
      </p>
      <PromediosTable rows={view.promedios} seasons={seasons} teams={teams} relegated={new Set(view.relegated.byPromedio)} />
    </section>
  );
}

function NextPromedios({ view, teams }: { view: LeagueView; teams: Map<TeamId, Team> }) {
  const next = view.season + 1;
  const { seasons } = promediosRules(next);
  const carried = seasons.filter((s) => s <= view.season);
  // Los que hoy descenderían no van a estar en Primera el año que viene: se muestran aparte.
  const goingDown = new Map<TeamId, string>([
    ...view.relegated.byPromedio.map((id): [TeamId, string] => [id, `hoy desciende en ${view.season}`]),
    ...view.relegated.byAnnualTable.map((id): [TeamId, string] => [id, `hoy desciende en ${view.season}`]),
  ]);
  const staying = view.nextPromedios.filter((r) => !goingDown.has(r.teamId));
  const last = staying.at(-1);
  const tiedWithLast = last ? staying.filter((r) => truncate(r.average, 3) === truncate(last.average, 3)) : [];
  const rows = [...staying, ...view.nextPromedios.filter((r) => goingDown.has(r.teamId))];

  return (
    <section className="card">
      <h3>Promedios {next}</h3>
      <p className="note">
        En {next} se promedian {seasons.join(', ')}: {seasons[0] - 1} deja de contar. Esta tabla muestra con qué promedio arranca cada equipo
        el año que viene ({carried.join(' + ')}), antes de jugar {next}.
      </p>
      <ul className="facts">
        <li>
          Los 2 ascendidos de la Primera Nacional arrancan {next} sin promedio: se calcula solo con lo que jueguen en {next}.
        </li>
        <li>Los equipos que hoy descenderían en {view.season} figuran abajo, sin posición.</li>
        {last && tiedWithLast.length === 1 && (
          <li>
            Hoy el último sería <strong>{teams.get(last.teamId)?.name}</strong> con {truncate(last.average, 3)}.
          </li>
        )}
        {tiedWithLast.length > 1 && (
          <li>
            Hoy comparten el último lugar con {truncate(last!.average, 3)}:{' '}
            <strong>{tiedWithLast.map((r) => teams.get(r.teamId)?.name).join(' y ')}</strong>. Si terminara así, habría partido de desempate.
          </li>
        )}
      </ul>
      <PromediosTable
        rows={rows}
        seasons={carried}
        futureSeason={next}
        teams={teams}
        relegated={new Set(tiedWithLast.map((r) => r.teamId))}
        muted={goingDown}
      />
    </section>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hourCycle: 'h23', dateStyle: 'short', timeStyle: 'short' });

/**
 * De cuándo son los datos. La nube revisa cada 5 minutos pero solo publica si algo cambió, así que la hora de publicación
 * puede ser vieja aunque los datos estén al día: por eso se muestra también la última revisión.
 */
function Updated({ publishedAt, liveAt }: { publishedAt: string; liveAt?: string }) {
  const checkedAt = useLastCheck();
  const unchangedSince = checkedAt && checkedAt > publishedAt;
  return (
    <p className="updated">
      Datos: ESPN · último cambio {when(publishedAt)}
      {unchangedSince && ` · revisado ${when(checkedAt)}, sin novedades`}
      {liveAt && ` · resultados del día consultados ${when(liveAt)}`}
    </p>
  );
}
