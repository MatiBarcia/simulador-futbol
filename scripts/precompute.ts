// Corre la simulación completa y guarda lo que muestra la página en public/data/lpf/simulation.json.
// Uso: npm run precompute -- [--previous <archivo o URL de un simulation.json anterior>]
// Si el anterior se calculó con los mismos datos, se reutiliza y no se simula de nuevo.
import { readFile, writeFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { parseSeasonData } from '../src/domain/schema.ts';
import type { ExactGoal, ExactInput } from '../src/engine/exact.ts';
import { precompute, PRECOMPUTED_VERSION, simulationInputHash, type PrecomputedSimulation } from '../src/engine/precomputed.ts';
import { simulationScope } from '../src/engine/scope.ts';
import { createSimulation, mergeResults, type SimulationResult } from '../src/engine/simulate.ts';
import type { ExactOutput } from './exact-worker.ts';

const ITERATIONS = 200_000;
/**
 * Con más de media temporada por jugar cada simulación tarda mucho más: alcanza con menos (el error típico es de ±0,2
 * puntos porcentuales) y así la nube no se atrasa.
 */
const ITERATIONS_EARLY = 50_000;
const EARLY_PENDING = 225;
const BATCH = 10_000;

const DATA_DIR = new URL('../public/data/', import.meta.url);
const OUT = new URL('lpf/simulation.json', DATA_DIR);
const readJson = async (path: string) => JSON.parse(await readFile(new URL(path, DATA_DIR), 'utf8')) as unknown;

const index = (await readJson('lpf/index.json')) as { seasons: number[]; current: number; next?: number; cups?: string[] };
const readSeason = async (path: string) => parseSeasonData(await readJson(path));
const readCups = (year: number) => Promise.all((index.cups ?? []).map((c) => readSeason(`${c}/${year}.json`)));
const { seasons, cups, current } = simulationScope({
  seasons: await Promise.all(index.seasons.map((s) => readSeason(`lpf/${s}.json`))),
  cups: await readCups(index.current),
  current: index.current,
  next: index.next ? { season: await readSeason(`lpf/${index.next}.json`), cups: await readCups(index.next) } : undefined,
});
const pending = seasons.find((s) => s.season === current)!.matches.filter((m) => m.phase === 'regular' && m.status !== 'finished').length;
const iterations = pending > EARLY_PENDING ? ITERATIONS_EARLY : ITERATIONS;
const basedOn = simulationInputHash(seasons, cups);

const previousArg = process.argv.indexOf('--previous');
const previous = previousArg > 0 ? await loadPrevious(process.argv[previousArg + 1]) : undefined;
if (previous?.basedOn === basedOn && previous.iterations >= iterations) {
  await writeFile(OUT, JSON.stringify(previous));
  console.log(`Sin cambios en los resultados (${basedOn}): se reutiliza la simulación del ${previous.generatedAt}.`);
  process.exit(0);
}

const start = performance.now();
// "¿Todavía puede?" exacto, con el solver HiGHS (solo en la nube: no se incluye en el sitio).
const exactResult = runExact({ seasons, cups, season: current });
exactResult.catch(() => {}); // si falla, el error sale en el await de abajo
const simulation = createSimulation({ seasons, cups, season: current, fixed: {} });
let result: SimulationResult | undefined;
while ((result?.iterations ?? 0) < iterations) {
  const batch = simulation.run(BATCH);
  result = result ? mergeResults(result, batch) : batch;
}
const simulated = performance.now();
const exact = await exactResult;
const output = precompute(result!, basedOn, {
  answer: (teamId, goal) => exact.answers[teamId]?.[goal as ExactGoal],
  clinched: exact.clinched,
});
await writeFile(OUT, JSON.stringify(output));
console.log(
  `${result!.iterations.toLocaleString('es-AR')} simulaciones de ${current} en ${((simulated - start) / 1000).toFixed(1)} s, ` +
    `análisis en ${((performance.now() - simulated) / 1000).toFixed(1)} s (${basedOn}).`,
);

function runExact(input: ExactInput): Promise<ExactOutput> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./exact-worker.ts', import.meta.url), { workerData: input });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', (code) => reject(new Error(`El cálculo exacto terminó sin resultado (código ${code})`)));
  });
}

async function loadPrevious(source: string | undefined): Promise<PrecomputedSimulation | undefined> {
  if (!source) return undefined;
  try {
    const text = /^https?:/.test(source) ? await (await fetch(source)).text() : await readFile(source, 'utf8');
    const json = JSON.parse(text) as PrecomputedSimulation;
    return json.version === PRECOMPUTED_VERSION ? json : undefined;
  } catch {
    return undefined; // primera vez, o el sitio todavía no existe
  }
}
