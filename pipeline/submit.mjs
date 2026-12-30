// Builds the translation or synthesis requests for a set of surahs and sends
// them to the Anthropic Message Batches API (50% cheaper, results within 24h).
// Each batch is recorded in jobs/<batch id>.json; collect.mjs writes the
// results once the batch has ended.
//
//   node pipeline/submit.mjs --task translate --surahs 103,112-114 --model claude-sonnet-5-5
//   node pipeline/submit.mjs --task synthesis --surahs 1 --model claude-sonnet-5-5 --dry-run
//   node pipeline/submit.mjs --task summary --surahs 1-114 --model claude-sonnet-5-5
//   node pipeline/submit.mjs --task map --surahs 1-114 --model claude-opus-5-5
//   node pipeline/submit.mjs --task author --surahs 1-114 --model claude-sonnet-5-6 \
//     --qutb-dir /tmp/qutb --shaarawi-dir /tmp/shaarawi \
//     --shaarawi-archive-dir /tmp/shaarawi-archive   (see authors.mjs)
//   node pipeline/submit.mjs --task repair --surahs 1-114 --tafsir ar-tafsir-ibn-kathir --model claude-sonnet-5-6
//     (translates again the passages of an Arabic tafsir whose translation
//     came back still in Arabic or is missing; --tafsir is optional, all tafsirs otherwise,
//     and --tafsir -<id> leaves one out)
//   node pipeline/submit.mjs --task anon --surahs 1-114 --model claude-sonnet-5-6 --out anon
//     (rewrites the published syntheses without naming any scholar, into
//     <out>/synthesis/; verses already rewritten there are skipped, and the
//     damaged ones are left for --task synthesis --out <out>)
//   (--out pilot/<name> writes the results to a separate folder)
import { existsSync } from 'node:fs';

import Anthropic from '@anthropic-ai/sdk';

import { AUTHORS, qutbPassages, shaarawiText, spa5kText } from './authors.mjs';
import { corpusFor, READING_LANGS, VERSE_COUNTS } from './catalog.mjs';
import {
  arg,
  authorsFile,
  fetchOriginal,
  mapFile,
  groupVerses,
  parseSurahs,
  readJson,
  ROOT,
  splitChunks,
  summaryFile,
  synthesisFile,
  translationFile,
  writeJson,
} from './lib.mjs';
import {
  ANON_SYSTEM,
  authorSystem,
  authorUser,
  MAP_SCHEMA,
  MAP_SYSTEM,
  mapUser,
  SUMMARY_SYSTEM,
  SYNTHESIS_SCHEMA,
  SYNTHESIS_SYSTEM,
  summaryUser,
  synthesisUser,
  translationSystem,
  translationUser,
} from './prompts.mjs';

const task = arg('task');
const surahs = parseSurahs(arg('surahs', ''));
const model = arg('model', 'claude-sonnet-5-5');
const out = arg('out', '');
const dryRun = process.argv.includes('--dry-run');

if (!['translate', 'repair', 'synthesis', 'summary', 'map', 'author', 'anon'].includes(task) || surahs.length === 0) {
  console.error('Usage: submit.mjs --task translate|repair|synthesis|summary|map|author|anon --surahs 1,2-5 [--model ID] [--out DIR] [--dry-run]');
  process.exit(1);
}

const MAX_REQUESTS = 90_000;
const MAX_BYTES = 200 * 1024 * 1024;

let seq = 0;
const requests = []; // { custom_id, params, meta }

async function buildTranslations() {
  for (const surah of surahs) {
    const count = VERSE_COUNTS[surah - 1];
    for (const tafsir of corpusFor(surah)) {
      if (tafsir.noTranslation) continue;
      const targets = READING_LANGS.filter(
        (lang) => lang !== tafsir.lang && !existsSync(translationFile(lang, tafsir.id, surah, out)),
      );
      if (targets.length === 0) continue;
      const groups = groupVerses(await fetchOriginal(tafsir.id, surah, count));
      for (const lang of targets) {
        groups.forEach((group, g) => {
          const chunks = splitChunks(group.text);
          chunks.forEach((text, c) => {
            requests.push({
              custom_id: `t${++seq}`,
              meta: { lang, id: tafsir.id, surah, group: g, ayahs: group.ayahs, chunk: c, chunks: chunks.length },
              params: {
                model,
                max_tokens: 32000,
                output_config: { effort: 'low' },
                system: [
                  { type: 'text', text: translationSystem(tafsir.lang, lang), cache_control: { type: 'ephemeral' } },
                ],
                messages: [
                  {
                    role: 'user',
                    content: translationUser({ tafsir, surah, ayahs: group.ayahs, chunk: c, chunks: chunks.length, text }),
                  },
                ],
              },
            });
          });
        });
      }
    }
    console.log(`surah ${surah}: ${requests.length} requests so far`);
  }
}

// A translation is "still in Arabic" when it has more Arabic letters than
// Latin ones: the model translated only the Qur'an quotations and copied the
// rest of the commentary.
function stillArabic(text) {
  if (!text) return false;
  const arabic = text.match(/[\u0600-\u06FF]/g)?.length ?? 0;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  return arabic > latin;
}

// --tafsir id: only that tafsir; --tafsir -id: every tafsir except that one.
const tafsirFilter = arg('tafsir', '');
const keepTafsir = (id) =>
  !tafsirFilter || (tafsirFilter.startsWith('-') ? id !== tafsirFilter.slice(1) : id === tafsirFilter);

function translationRequest(tafsir, lang, surah, group, g, meta = {}) {
  const chunks = splitChunks(group.text);
  chunks.forEach((text, c) => {
    requests.push({
      custom_id: `t${++seq}`,
      meta: { lang, id: tafsir.id, surah, group: g, ayahs: group.ayahs, chunk: c, chunks: chunks.length, ...meta },
      params: {
        model,
        max_tokens: 32000,
        output_config: { effort: 'low' },
        system: [{ type: 'text', text: translationSystem(tafsir.lang, lang), cache_control: { type: 'ephemeral' } }],
        messages: [
          {
            role: 'user',
            content: translationUser({ tafsir, surah, ayahs: group.ayahs, chunk: c, chunks: chunks.length, text }),
          },
        ],
      },
    });
  });
}

// Passages of published translations that are still in Arabic, asked again.
async function buildRepairs() {
  for (const surah of surahs) {
    const count = VERSE_COUNTS[surah - 1];
    for (const tafsir of corpusFor(surah)) {
      if (tafsir.lang !== 'ar' || tafsir.noTranslation || !keepTafsir(tafsir.id)) continue;
      const langs = READING_LANGS.filter((lang) => lang !== 'ar');
      const published = await Promise.all(langs.map((lang) => readJson(translationFile(lang, tafsir.id, surah, out), null)));
      const groups = groupVerses(await fetchOriginal(tafsir.id, surah, count));
      langs.forEach((lang, l) => {
        groups.forEach((group, g) => {
          // A passage still in Arabic, or with no translation at all (a request
          // that failed, or a whole surah file that was never written).
          const texts = published[l];
          if (!texts || group.ayahs.some((a) => !texts[a - 1]?.trim()) || stillArabic(texts[group.ayahs[0] - 1])) {
            translationRequest(tafsir, lang, surah, group, g);
          }
        });
      });
    }
    console.log(`surah ${surah}: ${requests.length} requests so far`);
  }
}

async function buildSyntheses() {
  const quran = await (
    await fetch('https://raw.githubusercontent.com/fawazahmed0/quran-api/1/editions/ara-quranuthmanienc.min.json')
  ).json();
  for (const surah of surahs) {
    const count = VERSE_COUNTS[surah - 1];
    const existing = await readJson(synthesisFile(surah, out), {});
    const missing = [];
    for (let ayah = 1; ayah <= count; ayah++) {
      if (READING_LANGS.some((lang) => !existing[lang]?.[ayah - 1])) missing.push(ayah);
    }
    if (missing.length === 0) continue;
    const corpus = corpusFor(surah);
    const originals = await Promise.all(corpus.map((t) => fetchOriginal(t.id, surah, count)));
    for (const ayah of missing) {
      const sources = corpus.map((t, i) => ({ ...t, text: originals[i][ayah - 1] })).filter((s) => s.text);
      const verseText = quran.quran.find((v) => v.chapter === surah && v.verse === ayah).text;
      requests.push({
        custom_id: `s${++seq}`,
        meta: { surah, ayah, sources: sources.length },
        params: {
          model,
          max_tokens: 16000,
          output_config: { effort: 'medium', format: { type: 'json_schema', schema: SYNTHESIS_SCHEMA } },
          system: [{ type: 'text', text: SYNTHESIS_SYSTEM, cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content: synthesisUser({ surah, ayah, verseText, sources }) }],
        },
      });
    }
    console.log(`surah ${surah}: ${requests.length} requests so far`);
  }
}

// Syntheses whose published text is cut or empty in at least one language
// (checked on 2026-12-24): rewritten from the tafsirs, not by "anon".
const DAMAGED = new Set(
  '2:61 2:222 3:39 4:40 4:86 4:88 7:150 7:203 8:59 9:3 9:33 16:98 16:121 21:28 21:94 26:68 26:180 33:4 35:4 36:16 36:68 37:43 37:63 41:25 42:33 43:72 46:32 54:14 59:8 86:11 87:1 89:22 106:4 111:1'.split(' '),
);

async function buildAnon() {
  if (!out) throw new Error('--task anon needs --out (the rewritten texts must not replace their source while it is read)');
  for (const surah of surahs) {
    const source = await readJson(synthesisFile(surah), {});
    const existing = await readJson(synthesisFile(surah, out), {});
    for (let ayah = 1; ayah <= VERSE_COUNTS[surah - 1]; ayah++) {
      if (READING_LANGS.every((lang) => existing[lang]?.[ayah - 1])) continue;
      const fr = source.fr?.[ayah - 1];
      if (!fr || DAMAGED.has(`${surah}:${ayah}`)) continue;
      requests.push({
        custom_id: `n${++seq}`,
        meta: { surah, ayah },
        params: {
          model,
          max_tokens: 16000,
          output_config: { effort: 'low', format: { type: 'json_schema', schema: SYNTHESIS_SCHEMA } },
          system: [{ type: 'text', text: ANON_SYSTEM, cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content: `Verse ${surah}:${ayah}\n\n${fr}` }],
        },
      });
    }
  }
}

// A three-sentence introduction per surah, in every reading language.
async function buildSummaries() {
  const fetchEdition = async (name) =>
    (await (await fetch(`https://raw.githubusercontent.com/fawazahmed0/quran-api/1/editions/${name}.min.json`)).json()).quran;
  const [ar, en] = await Promise.all([fetchEdition('ara-quranuthmanienc'), fetchEdition('eng-rowwadtranslati')]);
  const names = await (await fetch('https://raw.githubusercontent.com/fawazahmed0/quran-api/1/info.json')).json();
  const existing = await readJson(summaryFile(out), {});
  for (const surah of surahs) {
    if (READING_LANGS.every((lang) => existing[lang]?.[surah - 1])) continue;
    const verses = ar
      .filter((v) => v.chapter === surah)
      .map((v) => ({ n: v.verse, ar: v.text, en: en.find((e) => e.chapter === surah && e.verse === v.verse).text }));
    requests.push({
      custom_id: `m${++seq}`,
      meta: { surah },
      params: {
        model,
        max_tokens: 4000,
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: SYNTHESIS_SCHEMA } },
        system: [{ type: 'text', text: SUMMARY_SYSTEM, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: summaryUser({ surah, name: names.chapters[surah - 1].name, verses }) }],
      },
    });
  }
}

// The structure of each surah (sections and parts with titles), for the
// interactive surah map. Surahs that already have a map are skipped.
async function buildMaps() {
  const fetchEdition = async (name) =>
    (await (await fetch(`https://raw.githubusercontent.com/fawazahmed0/quran-api/1/editions/${name}.min.json`)).json()).quran;
  const [ar, en] = await Promise.all([fetchEdition('ara-quranuthmanienc'), fetchEdition('eng-rowwadtranslati')]);
  const names = await (await fetch('https://raw.githubusercontent.com/fawazahmed0/quran-api/1/info.json')).json();
  const existing = await readJson(mapFile(out), {});
  for (const surah of surahs) {
    if (existing[surah]) continue;
    const verses = ar
      .filter((v) => v.chapter === surah)
      .map((v) => ({ n: v.verse, ar: v.text, en: en.find((e) => e.chapter === surah && e.verse === v.verse).text }));
    requests.push({
      custom_id: `p${++seq}`,
      meta: { surah },
      params: {
        model,
        max_tokens: 32000,
        output_config: { effort: 'high', format: { type: 'json_schema', schema: MAP_SCHEMA } },
        system: [{ type: 'text', text: MAP_SYSTEM, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: mapUser({ surah, name: names.chapters[surah - 1].name, verses }) }],
      },
    });
  }
}

// Short summaries of Sayyid Qutb, al-Sha'rawi, Ibn 'Ashur and al-Shinqiti, one per passage of Qutb's
// book (see authors.mjs). Passages that already have a summary are skipped.
async function buildAuthorNotes() {
  const qutbDir = arg('qutb-dir');
  const shaarawiDir = arg('shaarawi-dir');
  const shaarawiArchiveDir = arg('shaarawi-archive-dir', '');
  if (!qutbDir || !shaarawiDir) throw new Error('--task author needs --qutb-dir and --shaarawi-dir');
  const quran = (
    await (await fetch('https://raw.githubusercontent.com/fawazahmed0/quran-api/1/editions/ara-quranuthmanienc.min.json')).json()
  ).quran;
  const passages = await qutbPassages(qutbDir);
  for (const surah of surahs) {
    const existing = await readJson(authorsFile(surah, out), {});
    for (const p of passages.filter((x) => x.surah === surah)) {
      const verses = quran
        .filter((v) => v.chapter === surah && v.verse >= p.from && v.verse <= p.to)
        .map((v) => ({ n: v.verse, ar: v.text }));
      const texts = {
        qutb: p.text,
        shaarawi: await shaarawiText(shaarawiDir, surah, p.from, p.to, shaarawiArchiveDir),
        ibnashur: await spa5kText('ibnashur', surah, p.from, p.to),
        shinqiti: await spa5kText('shinqiti', surah, p.from, p.to),
      };
      for (const [key, text] of Object.entries(texts)) {
        if (!text || existing[key]?.some((n) => n.from === p.from)) continue;
        requests.push({
          custom_id: `a${++seq}`,
          meta: { surah, from: p.from, to: p.to, author: key },
          params: {
            model,
            max_tokens: 16000,
            output_config: { effort: 'medium', format: { type: 'json_schema', schema: SYNTHESIS_SCHEMA } },
            system: [{ type: 'text', text: authorSystem(AUTHORS[key]), cache_control: { type: 'ephemeral' } }],
            messages: [
              { role: 'user', content: authorUser({ ...AUTHORS[key], surah, from: p.from, to: p.to, verses, text }) },
            ],
          },
        });
      }
    }
  }
}

if (task === 'translate') await buildTranslations();
else if (task === 'repair') await buildRepairs();
else if (task === 'author') await buildAuthorNotes();
else if (task === 'synthesis') await buildSyntheses();
else if (task === 'anon') await buildAnon();
else if (task === 'map') await buildMaps();
else await buildSummaries();

const inputChars = requests.reduce((n, r) => n + r.params.messages[0].content.length, 0);
console.log(`${requests.length} requests, ${(inputChars / 1e6).toFixed(2)} M characters of source text`);
if (dryRun || requests.length === 0) process.exit(0);

// Split into batches that respect the API limits.
const batches = [[]];
let bytes = 0;
for (const r of requests) {
  const size = Buffer.byteLength(JSON.stringify(r.params));
  const current = batches.at(-1);
  if (current.length >= MAX_REQUESTS || bytes + size > MAX_BYTES) {
    batches.push([]);
    bytes = 0;
  }
  batches.at(-1).push(r);
  bytes += size;
}

const client = new Anthropic();
for (const batch of batches) {
  const created = await client.messages.batches.create({
    requests: batch.map(({ custom_id, params }) => ({ custom_id, params })),
  });
  await writeJson(`${ROOT}/jobs/${created.id}.json`, {
    batchId: created.id,
    task,
    model,
    surahs,
    out,
    createdAt: new Date().toISOString(),
    items: Object.fromEntries(batch.map((r) => [r.custom_id, r.meta])),
  });
  console.log(`Submitted batch ${created.id} (${batch.length} requests)`);
}
