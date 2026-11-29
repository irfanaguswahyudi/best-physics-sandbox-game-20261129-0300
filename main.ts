// Tumbleforge entrypoint (Node 22, standard library only): hands the game
// in by copying game/ and screenshots/ from beside this file to /output
// and writing /output/dossier.json with the vendored make.fun library.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier, DossierError, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES,
  GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps, as the kit documents them: the dossier text cap shapes
// the bytes; the rest refuse an entry the scorer would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  for (const line of checkOutput(out)) console.error(`  ${line}`);
  process.exitCode = 1;
}

// A plain-English pass over the output tree naming every cap it breaks,
// so a local run shows the problem before the entry is submitted.
function checkOutput(dir: string): string[] {
  const problems: string[] = [];
  const gameDir = join(dir, 'game');
  let entries = 0;
  let bytes = 0;
  const walk = (path: string, rel: string) => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      entries++;
      if (Buffer.byteLength(childRel) > GAME_PATH_MAX_BYTES) {
        problems.push(`game/${childRel}: path is over ${GAME_PATH_MAX_BYTES} bytes`);
      }
      const full = join(path, entry.name);
      if (entry.isDirectory()) walk(full, childRel);
      else if (entry.isFile()) bytes += lstatSync(full).size;
      else problems.push(`game/${childRel}: not a plain file or directory`);
    }
  };
  try {
    walk(gameDir, '');
  } catch {
    problems.push('game/ is missing or unreadable');
  }
  if (entries > 993) problems.push(`game/ has ${entries} entries (max 993)`);
  if (bytes > 50331648) problems.push(`game/ files total ${bytes} bytes (max 48 MiB)`);
  const index = join(gameDir, 'index.html');
  if (existsSync(index) && lstatSync(index).size > INDEX_HTML_MAX_BYTES) {
    problems.push(`game/index.html is over ${INDEX_HTML_MAX_BYTES} bytes`);
  }
  const shotsDir = join(dir, 'screenshots');
  try {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) problems.push('screenshots/ holds no image');
    if (shots.length > DOSSIER_MAX_IMAGES) {
      problems.push(`screenshots/ has ${shots.length} files (max ${DOSSIER_MAX_IMAGES})`);
    }
    for (const name of shots) {
      const size = lstatSync(join(shotsDir, name)).size;
      if (size > DOSSIER_MAX_BYTES) problems.push(`screenshots/${name} is ${size} bytes (max 256 KiB)`);
    }
  } catch {
    problems.push('screenshots/ is missing or unreadable');
  }
  return problems;
}
