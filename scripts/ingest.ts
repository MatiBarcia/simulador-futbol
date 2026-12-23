// Baja las temporadas con un DataProvider y escribe public/data/<competencia>/<año>.json.
// Uso: npm run ingest -- [años...]   (por defecto, las 3 temporadas de los promedios de la temporada actual)
// La temporada actual es la del año en curso, salvo que ESPN todavía no tenga ni un partido (ej. en enero, antes de que
// salga el fixture): ahí sigue siendo la del año anterior, así la página no queda vacía.
// Si ya salió el fixture de la temporada que viene, también se baja (`next` en index.json). Lo que ESPN todavía no tenga se
// completa con el fixture oficial de la AFA (data/fixtures/lpf-<año>.json).
// Las copas (Copa Argentina, Libertadores, Sudamericana) se bajan para la temporada actual y la que viene, si ya hay fixture.
// Los goles de la liga (para los goleadores) van aparte, en public/data/lpf/goles-<año>.json: se pide la ficha solo de los partidos
// que faltan. Los ya bajados salen del archivo local y del sitio publicado (variable SITE, en la nube).
// Un archivo que no cambió no se reescribe (conserva su generatedAt), así git no ve cambios de más.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { TOURNAMENT_NAMES } from '../src/adapters/espn/mapping.ts';
import { EspnProvider } from '../src/adapters/espn/EspnProvider.ts';
import { mergeOfficialFixture, type OfficialFixture } from '../src/adapters/officialFixture.ts';
import { seasonDataSchema } from '../src/domain/schema.ts';
import type { ProviderSeason } from '../src/adapters/DataProvider.ts';
import { CUP_COMPETITIONS, isPlayed, type CompetitionId, type SeasonData } from '../src/domain/types.ts';
import { fnv1a } from '../src/engine/hash.ts';
import { inferRounds } from '../src/engine/rounds.ts';
import { goalsOf, goalsSeason, type SeasonGoals } from '../src/engine/scorers.ts';

const DATA_DIR = new URL('../public/data/', import.meta.url);
const provider = new EspnProvider();
const thisYear = new Date().getFullYear();
const thisYearData = await provider.getSeason('lpf', thisYear);
const currentYear = thisYearData.matches.length > 0 ? thisYear : thisYear - 1;
if (currentYear !== thisYear) console.log(`ESPN todavía no tiene partidos de ${thisYear}: la temporada actual sigue siendo ${currentYear}.`);
const seasons = process.argv.slice(2).map(Number);
if (seasons.length === 0) seasons.push(currentYear - 2, currentYear - 1, currentYear);

const nextYear = currentYear + 1;
const nextYearData = nextYear === thisYear ? thisYearData : await provider.getSeason('lpf', nextYear);
const next = nextYearData.matches.length > 0 ? nextYear : undefined;
if (next && !seasons.includes(next)) seasons.push(next);

const contents: string[] = [];

async function withOfficialFixture(raw: ProviderSeason, season: number): Promise<ProviderSeason> {
  const text = await readFile(new URL(`../data/fixtures/lpf-${season}.json`, import.meta.url), 'utf8').catch(() => undefined);
  return text ? mergeOfficialFixture(raw, JSON.parse(text) as OfficialFixture, TOURNAMENT_NAMES) : raw;
}

async function ingest(competition: CompetitionId, season: number): Promise<SeasonData> {
  let raw: ProviderSeason;
  if (competition !== 'lpf') raw = await provider.getSeason(competition, season);
  else {
    const downloaded = season === thisYear ? thisYearData : season === nextYear ? nextYearData : await provider.getSeason('lpf', season);
    raw = await withOfficialFixture(downloaded, season);
  }
  const data: SeasonData = seasonDataSchema.parse({
    competition,
    season,
    provider: provider.id,
    generatedAt: new Date().toISOString(),
    teams: raw.teams.sort((a, b) => a.name.localeCompare(b.name)),
    tournaments: raw.tournaments,
    matches: inferRounds(raw.matches).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
  });
  const dir = new URL(`${competition}/`, DATA_DIR);
  const file = new URL(`${season}.json`, dir);
  await mkdir(dir, { recursive: true });

  const previous = await readFile(file, 'utf8').then((t) => JSON.parse(t) as SeasonData).catch(() => undefined);
  const withoutDate = (d: SeasonData) => JSON.stringify({ ...d, generatedAt: '' });
  const changed = !previous || withoutDate(previous) !== withoutDate(data);
  if (changed) await writeFile(file, format(data));
  contents.push(withoutDate(data));

  const pending = data.matches.filter((m) => m.status !== 'finished').length;
  console.log(`${competition} ${season}: ${data.teams.length} equipos, ${data.matches.length} partidos (${pending} sin terminar)${changed ? '' : ' · sin cambios'}`);
  return data;
}

/** Un resultado o un autor se puede corregir después del partido: por un día se vuelve a pedir. */
const RECHECK_MS = 36 * 3_600_000;
const PARALLEL = 10;

async function ingestGoals(data: SeasonData) {
  const name = `goles-${data.season}.json`;
  const file = new URL(`lpf/${name}`, DATA_DIR);
  const parse = (t: string) => JSON.parse(t) as SeasonGoals;
  const local = await readFile(file, 'utf8').then(parse).catch(() => undefined);
  const site = process.env.SITE;
  const published = site
    ? await fetch(`${site}/data/lpf/${name}`, { cache: 'no-store' }).then((r) => (r.ok ? (r.json() as Promise<SeasonGoals>) : undefined)).catch(() => undefined)
    : undefined;
  const known: SeasonGoals = {
    season: data.season,
    players: { ...local?.players, ...published?.players },
    matches: { ...local?.matches, ...published?.matches },
  };

  const played = data.matches.filter(isPlayed);
  const queue = played.filter((m) => !known.matches[m.id] || Date.now() - Date.parse(m.date) < RECHECK_MS);
  const asked = queue.length;
  const missing: string[] = [];
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let m = queue.pop(); m; m = queue.pop()) {
        // Sin los goles de un partido el resto sigue sirviendo: se reintenta en la próxima corrida.
        const detail = await provider.getMatchDetail(m).catch(() => undefined);
        const found = detail && goalsOf(m, detail);
        if (found) {
          known.matches[m.id] = found.goals;
          Object.assign(known.players, found.players);
        } else if (!known.matches[m.id]) missing.push(m.id);
      }
    }),
  );

  // Siempre en el mismo orden (el de los partidos), así el archivo no cambia si los goles son los mismos.
  const goals: SeasonGoals = { season: data.season, players: {}, matches: {} };
  for (const m of played) {
    const list = known.matches[m.id];
    if (!list) continue;
    goals.matches[m.id] = list;
    for (const g of list) for (const id of [g.playerId, g.assistId]) if (id) goals.players[id] = known.players[id];
  }
  const text = `{"season":${goals.season},\n"players":${JSON.stringify(goals.players)},\n"matches":{\n${Object.entries(goals.matches)
    .map(([id, list]) => `${JSON.stringify(id)}:${JSON.stringify(list)}`)
    .join(',\n')}\n}}\n`;
  await writeFile(file, text);
  contents.push(text);
  console.log(`goles ${data.season}: ${Object.keys(goals.matches).length} de ${played.length} partidos (${asked} pedidos)${missing.length ? ` · incompletos: ${missing.join(', ')}` : ''}`);
}

const league = new Map<number, SeasonData>();
for (const season of seasons) league.set(season, await ingest('lpf', season));
const currentData = league.get(currentYear);
const withGoals = currentData && league.get(goalsSeason(currentData));
if (withGoals) await ingestGoals(withGoals);
for (const cup of CUP_COMPETITIONS) await ingest(cup, currentYear);
// Las de la temporada que viene, para poder simularla (pueden estar vacías todavía).
if (next) for (const cup of CUP_COMPETITIONS) await ingest(cup, next);

const index = {
  seasons: [currentYear - 2, currentYear - 1, currentYear],
  current: currentYear,
  next,
  cups: CUP_COMPETITIONS,
  /** Huella de todos los datos: si es igual a la del sitio publicado, no hace falta volver a publicar. */
  contentHash: fnv1a(contents.join('\n')),
  updatedAt: new Date().toISOString(),
};
await writeFile(new URL('lpf/index.json', DATA_DIR), JSON.stringify(index, null, 2) + '\n');

/** JSON legible pero compacto: un partido por línea, para que los diffs en git sean chicos. */
function format(data: SeasonData): string {
  const { matches, ...rest } = data;
  const head = JSON.stringify({ ...rest, matches: [] }, null, 2).replace(/\[\]\n}$/, '');
  return `${head}[\n${matches.map((m) => '    ' + JSON.stringify(m)).join(',\n')}\n  ]\n}\n`;
}
