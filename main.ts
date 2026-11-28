// UPHEAVAL's hand-in program: copy the game and its screenshots into /output and write the dossier
// the judge reads. Node 22, standard library only; the game itself is plain static files.
//
//   node serve.ts                  # play it at http://localhost:8080
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//   open out/dossier.json
//
// Outside the grader MAKEFUN_OUTPUT_DIR stands in for /output. The caps handed to buildDossier are
// the scorer's own: a 160 KiB source text, at most four screenshots of 256 KiB, 993 files and
// 48 MiB under game/, and paths shorter than 1000 bytes.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameSource = join(root, 'game');
const shotsSource = join(root, 'screenshots');

if (!existsSync(gameSource)) throw new Error('game/ is missing beside main.ts');
if (!existsSync(shotsSource)) throw new Error('screenshots/ is missing beside main.ts');

mkdirSync(output, { recursive: true });

// Replace rather than merge, so a stale file from an earlier run can never ride along.
for (const name of ['game', 'screenshots']) rmSync(join(output, name), { recursive: true, force: true });
cpSync(gameSource, join(output, 'game'), { recursive: true });
cpSync(shotsSource, join(output, 'screenshots'), { recursive: true });

const dossier = buildDossier(output, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});

writeFileSync(join(output, 'dossier.json'), dossier);
console.log(`handed in ${gameSource} -> ${output} (${dossier.length} bytes of dossier)`);
