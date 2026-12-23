import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { espnLeagueOf, mapSummary } from '../src/adapters/espn/details.ts';
import type { Match } from '../src/domain/types.ts';
import { dayOf, headToHead, matchesByDay, nextDay, teamAgenda } from '../src/engine/agenda.ts';
import { matchDate } from '../src/ui/format.ts';
import { randomScore } from '../src/engine/autofill.ts';
import { expectedGoals, outcomeProbabilities, scoreGrid, type Ratings } from '../src/engine/model.ts';
import { goalsOf, leaders, type SeasonGoals } from '../src/engine/scorers.ts';
import { mulberry32 } from '../src/engine/simulate.ts';

const read = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

describe('ficha de un partido', () => {
  it('final por penales: eventos, formaciones, estadísticas y penales', () => {
    const d = mapSummary(read('espn-summary-final')); // Central 0 (2) - 0 (4) River
    expect(d.venue).toBe('Estadio Único Diego Armando Maradona');
    expect(d.events.some((e) => e.kind === 'goal')).toBe(false);
    expect(d.events.find((e) => e.kind === 'substitution')).toMatchObject({ side: 'away', player: 'Giovanni González', other: 'Gonzalo Montiel' });
    expect(d.lineups!.home.starters).toHaveLength(11);
    expect(d.lineups!.away.starters).toHaveLength(11);
    expect(d.stats.find((s) => s.label === 'Posesión')!.percent).toBe(true);
    expect(d.shootout!.home.filter((s) => s.scored)).toHaveLength(2);
    expect(d.shootout!.away.filter((s) => s.scored)).toHaveLength(4);
  });

  it('un gol en contra cuenta para el rival: los goles de cada lado dan el resultado', () => {
    const { score, summary } = read('espn-summary-own-goal');
    const goals = mapSummary(summary).events.filter((e) => ['goal', 'penalty-goal', 'own-goal'].includes(e.kind));
    expect(goals.some((g) => g.kind === 'own-goal')).toBe(true);
    expect([goals.filter((g) => g.side === 'home').length, goals.filter((g) => g.side === 'away').length]).toEqual(score);
  });

  it('un partido sin datos no rompe', () => {
    expect(mapSummary({})).toEqual({ events: [], stats: [] });
  });

  it('cada torneo se busca en su liga de ESPN', () => {
    expect(['apertura', 'copa-argentina', 'copa-de-la-liga', 'liga'].map(espnLeagueOf)).toEqual(['arg.1', 'arg.copa', 'arg.copa_lpf', 'arg.1']);
  });
});

describe('goleadores', () => {
  const base = { date: '2026-03-01T20:00Z', homeId: 'a', awayId: 'b', status: 'finished', phase: 'regular', source: { provider: 'x', externalId: '1' } } as const;
  const event = (side: 'home' | 'away', kind: 'goal' | 'penalty-goal' | 'own-goal', playerId: string, otherId?: string) => ({
    id: playerId, kind, minute: '', side, player: playerId.toUpperCase(), playerId, ...(otherId && { other: otherId.toUpperCase(), otherId }),
  });
  const first: Match = { ...base, id: 'm1', tournamentId: 'apertura', homeGoals: 2, awayGoals: 1 };
  const second: Match = { ...base, id: 'm2', tournamentId: 'clausura', homeId: 'c', awayId: 'a', homeGoals: 1, awayGoals: 0 };
  const g1 = goalsOf(first, { stats: [], events: [event('home', 'goal', 'x', 'y'), event('home', 'penalty-goal', 'y'), event('away', 'own-goal', 'x')] })!;
  const g2 = goalsOf(second, { stats: [], events: [event('home', 'goal', 'x')] })!;
  const data: SeasonGoals = { season: 2026, players: { ...g1.players, ...g2.players }, matches: { m1: g1.goals, m2: g2.goals } };

  it('por torneo y en todo el año, sin contar los goles en contra', () => {
    expect(leaders(data, [first], 'goals')).toEqual([
      { playerId: 'x', player: 'X', teamId: 'a', value: 1, penalties: 0 },
      { playerId: 'y', player: 'Y', teamId: 'a', value: 1, penalties: 1 },
    ]);
    // Cambió de equipo: figura con el último.
    expect(leaders(data, [first, second], 'goals')[0]).toMatchObject({ playerId: 'x', teamId: 'c', value: 2 });
    expect(leaders(data, [first, second], 'assists')).toMatchObject([{ playerId: 'y', value: 1 }]);
  });

  it('si faltan goles por cargar, el partido no se da por completo', () => {
    expect(goalsOf(first, { stats: [], events: [event('home', 'goal', 'x')] })).toBeUndefined();
  });

  it('los datos publicados: líderes del Apertura y del Clausura 2026', () => {
    const file = (name: string) => JSON.parse(readFileSync(new URL(`../public/data/lpf/${name}.json`, import.meta.url), 'utf8'));
    const season = file('2026').matches as Match[];
    const top = (id: string) => leaders(file('goles-2026'), season.filter((m) => m.tournamentId === id && m.phase === 'regular'), 'goals')[0];
    expect(top('apertura')).toMatchObject({ player: 'Gabriel Ávalos', value: 9 });
    expect(top('clausura').value).toBe(10);
  });
});

describe('agenda', () => {
  const match = (id: string, date: string, homeId: string, awayId: string, status: Match['status'] = 'scheduled'): Match => ({
    id, date, homeId, awayId, status, tournamentId: 'apertura', phase: 'regular', source: { provider: 'x', externalId: id },
  });
  const matches = [
    match('3', '2027-01-25T01:30Z', 'a', 'c'), // 22:30 del 24 en Argentina
    match('1', '2026-12-01T20:00Z', 'a', 'b', 'finished'),
    match('2', '2026-12-08T20:00Z', 'b', 'a', 'finished'),
  ];
  it('los días son los de Argentina y están en orden', () => {
    expect([...matchesByDay(matches).keys()]).toEqual(['2026-12-01', '2026-12-08', '2027-01-24']);
    expect(dayOf('2027-01-25T01:30Z')).toBe('2027-01-24');
  });
  it('sin día confirmado, un partido no figura en ningún día', () => {
    const tbd = { ...match('4', '2027-01-20T20:00Z', 'a', 'c'), timeTbd: true };
    expect(matchesByDay([tbd]).size).toBe(0);
    expect(matchDate(tbd)).toBe('Semana del 20/1');
    expect(matchDate({ ...tbd, date: '2027-01-24T20:00Z' })).toBe('Fin de semana del 24/1');
    expect(matchDate({ ...tbd, tournamentId: 'copa-argentina' })).toBe('Fecha a confirmar');
  });
  it('el próximo día con partidos se busca hasta 7 días adelante', () => {
    const days = ['2026-12-01', '2027-01-24'];
    expect(nextDay(days, '2026-12-01')).toBe('2026-12-01');
    expect(nextDay(days, '2027-01-17')).toBe('2027-01-24');
    expect(nextDay(days, '2027-01-16')).toBeUndefined();
    expect(nextDay(days, '2027-03-01')).toBeUndefined();
  });
  it('partidos de un equipo y cruces entre dos', () => {
    const a = teamAgenda(matches, 'a');
    expect([a.upcoming.map((m) => m.id), a.played.map((m) => m.id)]).toEqual([['3'], ['2', '1']]);
    expect(headToHead(matches, 'a', 'b').map((m) => m.id)).toEqual(['2', '1']);
  });
});

it('completar: los resultados salen con las chances que muestra el Simulador', () => {
  const ratings: Ratings = { attack: new Map([['a', 1.6]]), defense: new Map([['b', 1.3]]), homeGoals: 1.2, awayGoals: 1, rho: 0.05 };
  const p = outcomeProbabilities(scoreGrid(...expectedGoals(ratings, 'a', 'b'), ratings.rho));
  const rng = mulberry32(7);
  const n = 20_000;
  let home = 0;
  let draw = 0;
  for (let i = 0; i < n; i++) {
    const r = randomScore(ratings, { homeId: 'a', awayId: 'b' }, rng);
    if (r.home > r.away) home++;
    else if (r.home === r.away) draw++;
  }
  expect(home / n).toBeCloseTo(p.home, 1);
  expect(draw / n).toBeCloseTo(p.draw, 1);
});
