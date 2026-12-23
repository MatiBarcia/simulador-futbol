// Completa partidos con un resultado posible, sorteado con las mismas chances que muestra el Simulador.
import type { Match } from '../domain/types.ts';
import { expectedGoals, scoreGrid, type Ratings } from './model.ts';

export function randomScore(ratings: Ratings, match: Pick<Match, 'homeId' | 'awayId'>, rng: () => number = Math.random): { home: number; away: number } {
  const grid = scoreGrid(...expectedGoals(ratings, match.homeId, match.awayId), ratings.rho);
  let u = rng();
  for (let home = 0; home < grid.length; home++) {
    for (let away = 0; away < grid[home].length; away++) {
      u -= grid[home][away];
      if (u < 0) return { home, away };
    }
  }
  return { home: 0, away: 0 };
}
