import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseSeasonData } from '../src/domain/schema.ts';
import { CUP_COMPETITIONS, type SeasonData } from '../src/domain/types.ts';
import { evenCupOdds } from '../src/engine/cups.ts';
import { buildLeagueView } from '../src/engine/league.ts';
import { expectedGoals, fitRatings, outcomeProbabilities, scoreGrid, tournamentRatings } from '../src/engine/model.ts';
import { applyFixed, simulate, type FixedResults } from '../src/engine/simulate.ts';
import { inferRounds } from '../src/engine/rounds.ts';
import { buildBracket } from '../src/engine/bracket.ts';
import { PLAYOFF_BRACKET_R16 } from '../src/rules/lpf.ts';
import { analyzeGoal, conditionalProbability, resultFor } from '../src/engine/analysis.ts';
import { hydrateAnalysis, precompute, simulationInputHash, type PrecomputedSimulation } from '../src/engine/precomputed.ts';
import { fixtureProvider } from './helpers.ts';

async function loadSeasons(): Promise<SeasonData[]> {
  const provider = fixtureProvider();
  return Promise.all(
    [2024, 2025, 2026].map(async (season) => {
      const s = await provider.getSeason('lpf', season);
      const matches = inferRounds(s.matches).sort((a, b) => a.date.localeCompare(b.date));
      return { competition: 'lpf' as const, season, provider: 'espn', generatedAt: '', ...s, matches };
    }),
  );
}

async function loadCups(): Promise<SeasonData[]> {
  const provider = fixtureProvider();
  return Promise.all(
    CUP_COMPETITIONS.map(async (competition) => ({ competition, season: 2026, provider: 'espn', generatedAt: '', ...(await provider.getSeason(competition, 2026)) })),
  );
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('modelo de goles', () => {
  it('da probabilidades que suman 1 y ventaja de local', async () => {
    const seasons = await loadSeasons();
    const r = fitRatings(seasons.flatMap((s) => s.matches), { asOf: '2026-10-26', halfLifeDays: 730, priorGoals: 6, rho: -0.04 });
    expect(r.homeGoals).toBeGreaterThan(r.awayGoals);
    const [lh, la] = expectedGoals(r, 'boca-juniors', 'estudiantes-rc');
    const p = outcomeProbabilities(scoreGrid(lh, la, r.rho));
    expect(p.home + p.draw + p.away).toBeCloseTo(1, 10);
    expect(p.home).toBeGreaterThan(p.away);
    // Un equipo sin datos cuenta como promedio.
    expect(expectedGoals(r, 'equipo-nuevo', 'otro-nuevo')).toEqual([r.homeGoals, r.awayGoals]);
  });
});

describe('simulate', () => {
  it('las probabilidades son consistentes', async () => {
    const seasons = await loadSeasons();
    const cups = await loadCups();
    const result = simulate({ seasons, cups, season: 2026, fixed: {}, iterations: 300, seed: 42 });
    expect(result.tournamentId).toBe('clausura');
    expect(result.simulatedMatches).toBeGreaterThan(0);
    expect(sum(result.teams.map((t) => t.champion))).toBeCloseTo(1, 10);
    expect(sum(result.teams.map((t) => t.leagueChampion))).toBeCloseTo(1, 10);
    expect(sum(result.teams.map((t) => t.relegated))).toBeCloseTo(2, 10);
    expect(sum(result.teams.map((t) => t.playoffs))).toBeCloseTo(16, 10);
    for (const t of result.teams) expect(sum(t.positions)).toBeCloseTo(1, 10);
    // 6 cupos a la Libertadores, más uno por cada campeón argentino de la Libertadores o la Sudamericana.
    const libertadores = sum(result.teams.map((t) => t.libertadores));
    expect(libertadores).toBeGreaterThanOrEqual(6);
    expect(libertadores).toBeLessThanOrEqual(8);
    expect(sum(result.teams.map((t) => t.sudamericana))).toBeCloseTo(6, 10);
    // Belgrano ganó el Apertura y no puede descender: tiene la Libertadores asegurada.
    expect(result.teams.find((t) => t.teamId === 'belgrano')!.libertadores).toBe(1);
    // Est. Río Cuarto no puede salvarse del último puesto en promedios.
    expect(result.teams.find((t) => t.teamId === 'estudiantes-rc')!.relegatedByPromedio).toBe(1);

    // Títulos nacionales: un campeón por título y la cantidad justa de participantes en las supercopas del año que viene.
    for (const title of ['trofeo', 'copaArgentina', 'supercopaArgentina'] as const) expect(sum(result.teams.map((t) => t[title]))).toBeCloseTo(1, 10);
    expect(sum(result.teams.map((t) => t.superArg))).toBeCloseTo(2, 10);
    expect(sum(result.teams.map((t) => t.superInt))).toBeCloseTo(2, 10);
    expect(sum(result.teams.map((t) => t.recopa))).toBeCloseTo(3, 10);
    // Belgrano (campeón del Apertura) juega el Trofeo; Rosario Central ganó la Supercopa Internacional 2026: juega la Recopa.
    expect(result.teams.find((t) => t.teamId === 'belgrano')!.trofeo).toBeGreaterThan(0);
    expect(result.teams.find((t) => t.teamId === 'rosario-central')!.recopa).toBe(1);
    // Solo Estudiantes o Ind. Rivadavia pueden ganar la Supercopa Argentina 2026.
    const supercopa = result.teams.filter((t) => t.supercopaArgentina > 0).map((t) => t.teamId).sort();
    expect(supercopa).toEqual(['estudiantes-lp', 'independiente-rivadavia']);
  });

  const league = (y: number) => parseSeasonData(JSON.parse(readFileSync(new URL(`../public/data/lpf/${y}.json`, import.meta.url), 'utf8')));

  it('antes de la primera fecha todos tienen la misma chance, sin importar los años anteriores', () => {
    const next = league(2027);
    const scheduled = { ...next, matches: next.matches.map((m) => ({ ...m, status: 'scheduled' as const, homeGoals: undefined, awayGoals: undefined })) };
    const result = simulate({ seasons: [league(2025), league(2026), scheduled], cups: [], season: 2027, fixed: {}, iterations: 100, seed: 5 });
    for (const t of result.teams) {
      expect(t.playoffs).toBeCloseTo(8 / 15, 10);
      expect(t.leagueChampion).toBeCloseTo(1 / 30, 10);
    }
    expect(sum(result.teams.map((t) => t.champion))).toBeCloseTo(1, 10);
    // Un 3 a 0 en la fecha 1 ya separa a los dos que jugaron; los demás siguen iguales entre sí.
    const [first, ...others] = scheduled.matches;
    const r = tournamentRatings([league(2026), { ...scheduled, matches: [{ ...first, status: 'finished', homeGoals: 3, awayGoals: 0 }, ...others] }], 2027, 'apertura');
    expect(r.attack.get(first.homeId)!).toBeGreaterThan(r.attack.get(first.awayId)!);
    expect([...r.attack.keys()].sort()).toEqual([first.homeId, first.awayId].sort());
  });

  it('el que no llega ni ganando todo lo que falta tiene 0', () => {
    const season = league(2026);
    const last = Math.max(...season.matches.filter((m) => m.tournamentId === 'clausura' && m.phase === 'regular').map((m) => m.round ?? 0));
    // El Clausura 2026 antes de la última fecha.
    const matches = season.matches
      .filter((m) => m.tournamentId !== 'clausura' || m.phase === 'regular')
      .map((m) => (m.tournamentId === 'clausura' && m.round === last ? { ...m, status: 'scheduled' as const, homeGoals: undefined, awayGoals: undefined } : m));
    const points = new Map<string, number>();
    const left = new Map<string, number>();
    for (const m of matches.filter((x) => x.tournamentId === 'clausura')) {
      for (const [id, own, rival] of [[m.homeId, m.homeGoals, m.awayGoals], [m.awayId, m.awayGoals, m.homeGoals]] as const) {
        if (m.status !== 'finished') left.set(id, (left.get(id) ?? 0) + 1);
        else points.set(id, (points.get(id) ?? 0) + (own! > rival! ? 3 : own === rival ? 1 : 0));
      }
    }
    const zones = Object.values(season.tournaments.find((t) => t.id === 'clausura')!.groups!);
    // Con 10 por encima alcanza aunque dos desciendan y dejen su lugar.
    const out = zones.flatMap((ids) => ids.filter((id) => ids.filter((r) => points.get(r)! > points.get(id)! + 3 * (left.get(id) ?? 0)).length >= 10));
    expect(out.length).toBeGreaterThan(0);
    const result = simulate({ seasons: [league(2025), { ...season, matches }], cups: [], season: 2026, fixed: {}, iterations: 300, seed: 8 });
    for (const id of out) expect(result.teams.find((t) => t.teamId === id)).toMatchObject({ playoffs: 0, champion: 0 });
  });

  it('en la Copa Argentina todos los que están en la misma ronda tienen la misma chance', () => {
    const read = (path: string) => parseSeasonData(JSON.parse(readFileSync(new URL(`../public/data/${path}/2027.json`, import.meta.url), 'utf8')));
    const cup = read('copa-argentina').matches.map((m) => ({ ...m, status: 'scheduled' as const, homeGoals: undefined, awayGoals: undefined, penalties: undefined }));
    const start = evenCupOdds(cup);
    expect(start.size).toBe(64);
    expect(new Set(start.values())).toEqual(new Set([1 / 64]));
    // El que gana duplica su chance y el que pierde queda afuera: siempre suma 1.
    const [first, ...others] = cup;
    const after = evenCupOdds([{ ...first, status: 'finished', homeGoals: 1, awayGoals: 0 }, ...others]);
    expect(after.get(first.homeId)).toBe(1 / 32);
    expect(after.has(first.awayId)).toBe(false);
    expect([...after.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });

  it('es reproducible con la misma semilla', async () => {
    const seasons = await loadSeasons();
    const cups = await loadCups();
    const a = simulate({ seasons, cups, season: 2026, fixed: {}, iterations: 100, seed: 7 });
    const b = simulate({ seasons, cups, season: 2026, fixed: {}, iterations: 100, seed: 7 });
    expect(a).toEqual(b);
  });

  it('con todos los resultados fijados, la fase regular deja de ser aleatoria', async () => {
    const seasons = await loadSeasons();
    const cups = await loadCups();
    const current = seasons[2];
    const pending = current.matches.filter((m) => m.phase === 'regular' && m.status !== 'finished');
    const fixed: FixedResults = Object.fromEntries(pending.map((m) => [m.id, { home: 1, away: 0 }]));
    const result = simulate({ seasons, cups, season: 2026, fixed, iterations: 50, seed: 1 });
    expect(result.simulatedMatches).toBe(0);

    const view = buildLeagueView(seasons.map((s) => (s.season === 2026 ? { ...s, matches: applyFixed(s.matches, fixed) } : s)), 2026);
    const leader = view.annual[0].teamId;
    expect(result.teams.find((t) => t.teamId === leader)!.leagueChampion).toBe(1);
    for (const zone of view.zones.clausura) {
      for (const row of zone.rows) {
        const odds = result.teams.find((t) => t.teamId === row.teamId)!;
        if (!row.unresolvedTie) expect(odds.positions[row.position - 1]).toBe(1);
      }
    }
  });

  it('termina aunque un partido de la llave esté en el fixture sin jugar', async () => {
    const seasons = await loadSeasons();
    const cups = await loadCups();
    const current = seasons[2];
    const pending = current.matches.filter((m) => m.phase === 'regular' && m.status !== 'finished');
    const fixed: FixedResults = Object.fromEntries(pending.map((m) => [m.id, { home: 1, away: 0 }]));
    const view = buildLeagueView(seasons.map((s) => (s.season === 2026 ? { ...s, matches: applyFixed(s.matches, fixed) } : s)), 2026);
    // Un octavo de final ya programado (como lo carga ESPN antes de jugarse).
    const [home, away] = buildBracket(view.zones.clausura, [], PLAYOFF_BRACKET_R16)[0].slots[0].teams as [string, string];
    const scheduled = { ...pending[0], id: 'octavo-programado', phase: 'round-of-16' as const, homeId: home, awayId: away, status: 'scheduled' as const, homeGoals: undefined, awayGoals: undefined };
    const withScheduled = seasons.map((s) => (s.season === 2026 ? { ...s, matches: [...s.matches, scheduled] } : s));
    const result = simulate({ seasons: withScheduled, cups, season: 2026, fixed, iterations: 20, seed: 3 });
    expect(sum(result.teams.map((t) => t.champion))).toBeCloseTo(1, 10);
  });
});

describe('analyzeGoal', () => {
  it('explica qué necesita un equipo', async () => {
    const seasons = await loadSeasons();
    const cups = await loadCups();
    const result = simulate({ seasons, cups, season: 2026, fixed: {}, iterations: 400, seed: 3 });
    const odds = result.teams.find((t) => t.teamId === 'river-plate')!;
    const analysis = analyzeGoal(result.samples, 'river-plate', 'libertadores');
    expect(analysis.probability).toBeCloseTo(odds.libertadores, 10);
    // Sus partidos que faltan aparecen, y ganar le conviene más que perder.
    expect(analysis.ownMatches.length).toBeGreaterThan(0);
    for (const m of analysis.ownMatches) {
      const win = m.outcomes.find((o) => resultFor(m.event, o.value, 'river-plate') === 'win');
      const loss = m.outcomes.find((o) => resultFor(m.event, o.value, 'river-plate') === 'loss');
      if (win && loss && win.frequency > 0.1 && loss.frequency > 0.1) expect(win.probability).toBeGreaterThanOrEqual(loss.probability);
    }
    // Las vías suman la probabilidad total.
    expect(sum(analysis.routes.map((r) => r.probability))).toBeCloseTo(analysis.probability, 10);
    if (analysis.probability > 0) expect(analysis.path).toBeDefined();
    // El Trofeo y la Supercopa Argentina no dan cupos: no aparecen como algo que lo ayude (River puede ganar el Trofeo
    // sin ganar el Clausura, como subcampeón del Apertura, y eso daba un "si gana el Trofeo → 86%" sin sentido).
    const competitions = [...analysis.ownMatches, ...analysis.helpers, ...(analysis.path?.steps.map((s) => s.effect) ?? [])].map((x) => x.event.competition);
    expect(competitions).not.toContain('trofeo');
    expect(competitions).not.toContain('supercopa-argentina');

    // Elegir resultados de sus partidos: sin elegir nada da la chance de hoy; fijar uno da lo mismo que su efecto.
    const scenarios = analysis.scenarios!;
    expect(scenarios.events).toEqual(analysis.ownMatches.map((m) => m.index).slice(0, scenarios.events.length));
    expect(conditionalProbability(scenarios, new Map()).probability).toBeCloseTo(analysis.probability, 10);
    const first = analysis.ownMatches[0];
    for (const o of first.outcomes) {
      expect(conditionalProbability(scenarios, new Map([[first.index, o.value]])).probability).toBeCloseTo(o.probability, 10);
    }

    expect(analyzeGoal(result.samples, 'belgrano', 'libertadores').status).toBe('done');
    expect(analyzeGoal(result.samples, 'estudiantes-rc', 'safe').status).toBe('out');
  });
});

describe('simulación precalculada', () => {
  it('guarda y recupera el mismo análisis', async () => {
    const seasons = await loadSeasons();
    const cups = await loadCups();
    const result = simulate({ seasons, cups, season: 2026, fixed: {}, iterations: 300, seed: 5 });
    const hash = simulationInputHash(seasons, cups);
    // Pasa por JSON, como en el sitio.
    const pre = JSON.parse(JSON.stringify(precompute(result, hash))) as PrecomputedSimulation;
    expect(pre.basedOn).toBe(hash);
    for (const goal of ['libertadores', 'safe'] as const) {
      const direct = analyzeGoal(result.samples, 'river-plate', goal);
      const hydrated = hydrateAnalysis(pre, 'river-plate', goal)!;
      expect(hydrated.probability).toBe(direct.probability);
      expect(hydrated.ownMatches).toEqual(direct.ownMatches);
      expect(hydrated.helpers).toEqual(direct.helpers.slice(0, 8));
      expect(hydrated.path?.steps.map((s) => [s.effect.index, s.value])).toEqual(direct.path?.steps.map((s) => [s.effect.index, s.value]));
    }
  });

  it('la huella no cambia con el minuto de un partido en juego, sí con un resultado final', async () => {
    const seasons = await loadSeasons();
    const cups = await loadCups();
    const base = simulationInputHash(seasons, cups);
    const pending = seasons[2].matches.find((m) => m.status !== 'finished')!;
    const withLive = seasons.map((s, i) => (i === 2 ? { ...s, matches: s.matches.map((m) => (m.id === pending.id ? { ...m, status: 'live' as const, homeGoals: 1, awayGoals: 0, clock: "67'" } : m)) } : s));
    expect(simulationInputHash(withLive, cups)).toBe(base);
    const withFinal = seasons.map((s, i) => (i === 2 ? { ...s, matches: s.matches.map((m) => (m.id === pending.id ? { ...m, status: 'finished' as const, homeGoals: 1, awayGoals: 0 } : m)) } : s));
    expect(simulationInputHash(withFinal, cups)).not.toBe(base);
  });
});
