// "¿Todavía puede?" exacto, en un hilo aparte: no depende de la simulación, así que las dos cosas corren a la vez.
import { parentPort, workerData } from 'node:worker_threads';
import type { TeamId } from '../src/domain/types.ts';
import { createExactAnalysis, EXACT_GOALS, type Clinched, type ExactAnswer, type ExactGoal, type ExactInput } from '../src/engine/exact.ts';
import { createSolver } from './solver.ts';

export interface ExactOutput {
  answers: Record<TeamId, Partial<Record<ExactGoal, ExactAnswer>>>;
  clinched: Clinched[];
}

const input = workerData as ExactInput;
const exact = createExactAnalysis(input, await createSolver());
const teams = input.seasons.find((s) => s.season === input.season)!.teams;
const answers: ExactOutput['answers'] = {};
for (const { id } of teams) {
  answers[id] = {};
  for (const goal of EXACT_GOALS) answers[id][goal] = exact.answer(id, goal);
}
parentPort!.postMessage({ answers, clinched: exact.clinched() } satisfies ExactOutput);
