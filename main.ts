// UPHEAVAL's hand-in program. It copies the game and its screenshots into /output, then writes
// dossier.json with the kit's buildDossier so the judge has something to read.
//
//   node serve.ts                                   # play at http://localhost:8080
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Node 22, standard library only: nothing is installed before this runs, and the game itself is
// plain static files. Outside the grader MAKEFUN_OUTPUT_DIR stands in for /output.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const target = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameDir = join(here, 'game');
const shotDir = join(here, 'screenshots');

for (const dir of [gameDir, shotDir]) {
  if (!existsSync(dir)) throw new Error(`${dir} is missing beside main.ts`);
}

mkdirSync(target, { recursive: true });

// Start clean, so nothing from an earlier run can ride along into the entry.
for (const name of ['game', 'screenshots']) {
  rmSync(join(target, name), { recursive: true, force: true });
}
cpSync(gameDir, join(target, 'game'), { recursive: true });
cpSync(shotDir, join(target, 'screenshots'), { recursive: true });

const dossier = buildDossier(target, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});

writeFileSync(join(target, 'dossier.json'), dossier);
console.log(`handed in ${gameDir} -> ${target} (${dossier.length} bytes of dossier)`);
