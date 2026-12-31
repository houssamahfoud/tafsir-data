// One-off clean-up of the published translations (2026-12-31 check):
// 1. removes the heading and "Translation:" lines the model added (cleanTranslation);
// 2. empties the passages listed in a JSON file ([lang, tafsir, surah, ayah], …),
//    with every verse that shares the same translation, so that
//    `submit.mjs --task repair` translates them again.
//
//   node pipeline/clean.mjs pipeline/retranslate-2026-12-31.json
import { readdir } from 'node:fs/promises';
import path from 'node:path';

import { cleanTranslation, readJson, ROOT, writeJson } from './lib.mjs';

const list = process.argv[2] ? await readJson(process.argv[2], []) : [];
const toEmpty = new Map(); // file -> Set of ayahs
for (const [lang, id, surah, ayah] of list) {
  const file = path.join(ROOT, 'translations', lang, id, `${surah}.json`);
  if (!toEmpty.has(file)) toEmpty.set(file, new Set());
  toEmpty.get(file).add(ayah);
}

let cleaned = 0;
let emptied = 0;
for (const lang of await readdir(path.join(ROOT, 'translations'))) {
  for (const id of await readdir(path.join(ROOT, 'translations', lang))) {
    for (const name of await readdir(path.join(ROOT, 'translations', lang, id))) {
      const file = path.join(ROOT, 'translations', lang, id, name);
      const texts = await readJson(file);
      const before = JSON.stringify(texts);
      const listed = toEmpty.get(file) ?? new Set();
      const stale = new Set([...listed].map((a) => texts[a - 1]).filter(Boolean));
      const out = texts.map((t) => {
        if (t && stale.has(t)) {
          emptied++;
          return '';
        }
        const c = cleanTranslation(t);
        if (c !== t) cleaned++;
        return c;
      });
      if (JSON.stringify(out) !== before) await writeJson(file, out);
    }
  }
}
console.log({ cleaned, emptied });
