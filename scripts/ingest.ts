// Baja las temporadas con un DataProvider y escribe public/data/<competencia>/<año>.json.
// Uso: npm run ingest -- [años...]   (por defecto, las 3 temporadas de los promedios de la temporada actual)
// La temporada actual es la del año en curso, salvo que ESPN todavía no tenga ni un partido (ej. en enero, antes de que
// salga el fixture): ahí sigue siendo la del año anterior, así la página no queda vacía.
// Si ya salió el fixture de la temporada que viene, también se baja (`next` en index.json). Lo que ESPN todavía no tenga se
// completa con el fixture oficial de la AFA (data/fixtures/lpf-<año>.json).
// Las copas (Copa Argentina, Libertadores, Sudamericana) se bajan para la temporada actual y la que viene, si ya hay fixture.
// Un archivo que no cambió no se reescribe (conserva su generatedAt), así git no ve cambios de más.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { TOURNAMENT_NAMES } from '../src/adapters/espn/mapping.ts';
import { EspnProvider } from '../src/adapters/espn/EspnProvider.ts';
import { mergeOfficialFixture, type OfficialFixture } from '../src/adapters/officialFixture.ts';
import { seasonDataSchema } from '../src/domain/schema.ts';
import type { ProviderSeason } from '../src/adapters/DataProvider.ts';
import { CUP_COMPETITIONS, type CompetitionId, type SeasonData } from '../src/domain/types.ts';
import { fnv1a } from '../src/engine/hash.ts';
import { inferRounds } from '../src/engine/rounds.ts';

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

async function ingest(competition: CompetitionId, season: number) {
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
}

for (const season of seasons) await ingest('lpf', season);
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
