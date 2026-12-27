// One-off trial: a short AI summary of one mufassir's commentary on one
// passage (the group of verses his text covers), in Arabic, French and
// English, with Sonnet 5.6 (Message Batches), for 40 passages of 10 tafsirs.
// The results are encrypted with trial/pub.pem and committed encrypted:
// nothing is published, and no text is printed.
import { readFileSync, writeFileSync } from 'node:fs';

import Anthropic from '@anthropic-ai/sdk';

import { CORPUS, VERSE_COUNTS } from '../pipeline/catalog.mjs';
import { fetchOriginal } from '../pipeline/lib.mjs';

const MODEL = process.env.TRIAL_MODEL || 'claude-sonnet-5-6';

const system = ({ author, title }) => `You write short notes for a Qur'an study app. Under each verse, the reader sees one note per classical commentator, headed "${author}, ${title} — AI summary". You receive ${author}'s commentary on a passage of the Qur'an (one verse or a group of verses), with the Arabic text of those verses.

Explain in plain words what ${author} says about this passage, so that a general reader understands his reading without the book:
- 50 to 90 words, in 2 to 4 sentences, plain and neutral, without headings or lists.
- Report his ideas as his ("${author} explains…", "he holds…", "he reports two views…, and prefers…"), never as facts of your own.
- Give his main points about the meaning of these verses: how he explains them, the views he reports, the one he prefers when he states a preference, and the ruling or lesson he draws. Keep exactly the weight he gives each view. When he reports views without choosing, do not choose for him.
- Leave out his chains of narration, his digressions, and minor grammatical or recitation details unless they are central to his reading.
- Name no other scholar, Companion, Successor, grammarian, reciter or legal school, and no book: write "he reports that some early authorities…", "others say…". You may name the Prophet ﷺ, the people of the story of the verse or of its occasion of revelation, and the collection a hadith comes from (al-Bukhari, Muslim…).
- Use only what is in his text. Do not add anything he does not say, and do not judge his views.
- If the text does not actually comment on these verses, return empty strings.

Write the same note in Arabic, French and English: "ar" in clear Modern Standard Arabic, "fr" in French, "en" in English. The three say exactly the same thing.`;

const SCHEMA = {
  type: 'object',
  properties: { ar: { type: 'string' }, fr: { type: 'string' }, en: { type: 'string' } },
  required: ['ar', 'fr', 'en'],
  additionalProperties: false,
};

const quran = (
  await (await fetch('https://raw.githubusercontent.com/fawazahmed0/quran-api/1/editions/ara-quranuthmanienc.min.json')).json()
).quran;
const verseText = (s, a) => quran.find((v) => v.chapter === s && v.verse === a).text;

const passages = JSON.parse(readFileSync('trial/passages.json', 'utf8'));
const requests = [];
const meta = {};
for (const [id, ref] of passages) {
  const tafsir = CORPUS.find((t) => t.id === id);
  const [surah, ayah] = ref.split(':').map(Number);
  const texts = await fetchOriginal(id, surah, VERSE_COUNTS[surah - 1]);
  const raw = texts[ayah - 1];
  const ayahs = texts.map((t, i) => (t === raw ? i + 1 : 0)).filter(Boolean);
  const from = ayahs[0];
  const to = ayahs.at(-1);
  // Same cost saving as the author notes: short-vowel marks removed.
  const text = raw.replace(/[\u064B-\u0652]/g, '');
  const verses = ayahs.map((n) => `${n}. ${verseText(surah, n)}`).join('\n');
  const range = from === to ? `verse ${from}` : `verses ${from}–${to}`;
  const custom_id = `${id}-${surah}-${from}-${to}`;
  meta[custom_id] = { id, surah, from, to, rawChars: raw.length, chars: text.length };
  requests.push({
    custom_id,
    params: {
      model: MODEL,
      max_tokens: 16000,
      system: system(tafsir),
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [
        {
          role: 'user',
          content: `Surah ${surah}, ${range}:\n${verses}\n\n<commentary author="${tafsir.author}" work="${tafsir.title}">\n${text}\n</commentary>`,
        },
      ],
    },
  });
}

if (process.env.DRY) {
  for (const [k, m] of Object.entries(meta)) console.log(k, m.rawChars, m.chars);
  console.log('total', Object.values(meta).reduce((a, m) => a + m.chars, 0), Object.values(meta).reduce((a, m) => a + m.rawChars, 0));
  process.exit(0);
}

const client = new Anthropic();
const batch = await client.messages.batches.create({ requests });
console.log(`batch ${batch.id}: ${requests.length} requests`);
let state = batch;
while (state.processing_status !== 'ended') {
  await new Promise((r) => setTimeout(r, 30_000));
  state = await client.messages.batches.retrieve(batch.id);
  console.log(state.processing_status, JSON.stringify(state.request_counts));
}

const out = {};
const usage = {};
for await (const result of await client.messages.batches.results(batch.id)) {
  const message = result.result.type === 'succeeded' ? result.result.message : null;
  for (const [k, v] of Object.entries(message?.usage ?? {})) if (typeof v === 'number') usage[k] = (usage[k] ?? 0) + v;
  out[result.custom_id] = message
    ? {
        ...meta[result.custom_id],
        stop: message.stop_reason,
        usage: message.usage,
        text: message.content.filter((b) => b.type === 'text').map((b) => b.text).join(''),
      }
    : { ...meta[result.custom_id], error: result.result.type };
}
writeFileSync('trial-results.json', JSON.stringify({ batch: batch.id, model: MODEL, usage, out }));
console.log('usage', JSON.stringify(usage));
