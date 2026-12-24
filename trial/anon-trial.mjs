// One-off trial: rewrite 40 verse syntheses without naming any scholar,
// with Haiku 5.5 and Sonnet 5.6 (Message Batches), to compare the two models.
// The results are encrypted with trial/pub.pem and uploaded as a workflow
// artifact: nothing is published or committed, and no text is printed.
import { readFileSync, writeFileSync } from 'node:fs';

import Anthropic from '@anthropic-ai/sdk';

const SYSTEM = `You edit the "synthesis of the tafsirs" shown for each verse in a Qur'an study app. You receive the French synthesis of one verse. Rewrite it so that it names no scholar, then give it in Arabic, French and English.

Rules:
- Remove every name of a commentator, scholar, Companion, Successor, grammarian, reciter, jurist or legal school, and every title of a tafsir or book (for example al-Tabari, Ibn Kathir, Ibn 'Abbas, Mujahid, al-Zamakhshari, Sibawayh, the Shafi'is, "al-Kashshaf"). Use neutral words instead: "some commentators", "others", "most commentators", "one view", "one reading".
- Keep the Prophet ﷺ, the prophets and people the Qur'an itself names, places and events, and the collection a hadith comes from (al-Bukhari, Muslim…), but not the narrators of a hadith.
- Keep every view, argument, legal ruling, reading and linguistic point, and the weight the text gives them ("most", "the majority", "a minority", "the preferred view"). When several names shared one view, it stays one view. Do not add, drop or merge views, and do not judge between them.
- Keep about the same length, minus the names, in short paragraphs without headings or lists.
- "fr" stays as close as possible to the given French text. "ar" (clear Modern Standard Arabic) and "en" say exactly the same thing as your "fr", nothing more and nothing less.`;

const SCHEMA = {
  type: 'object',
  properties: { ar: { type: 'string' }, fr: { type: 'string' }, en: { type: 'string' } },
  required: ['ar', 'fr', 'en'],
  additionalProperties: false,
};

const MODELS = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-6' };
const verses = JSON.parse(readFileSync('trial/verses.json', 'utf8'));
const client = new Anthropic();

const requests = [];
for (const [key, model] of Object.entries(MODELS)) {
  for (const ref of verses) {
    const [surah, ayah] = ref.split(':').map(Number);
    const fr = JSON.parse(readFileSync(`synthesis/${surah}.json`, 'utf8')).fr[ayah - 1];
    requests.push({
      custom_id: `${key}-${surah}-${ayah}`,
      params: {
        model,
        max_tokens: 16000,
        system: SYSTEM,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        messages: [{ role: 'user', content: `Verse ${surah}:${ayah}\n\n${fr}` }],
      },
    });
  }
}

const batch = await client.messages.batches.create({ requests });
console.log(`batch ${batch.id}: ${requests.length} requests`);
let state = batch;
while (state.processing_status !== 'ended') {
  await new Promise((r) => setTimeout(r, 30_000));
  state = await client.messages.batches.retrieve(batch.id);
  console.log(state.processing_status, JSON.stringify(state.request_counts));
}

const out = {};
const usage = { haiku: {}, sonnet: {} };
for await (const result of await client.messages.batches.results(batch.id)) {
  const key = result.custom_id.split('-')[0];
  const message = result.result.type === 'succeeded' ? result.result.message : null;
  for (const [k, v] of Object.entries(message?.usage ?? {})) {
    if (typeof v === 'number') usage[key][k] = (usage[key][k] ?? 0) + v;
  }
  out[result.custom_id] = message
    ? { stop: message.stop_reason, text: message.content.filter((b) => b.type === 'text').map((b) => b.text).join('') }
    : { error: result.result.type };
}
writeFileSync('trial-results.json', JSON.stringify({ batch: batch.id, usage, out }));
console.log('usage', JSON.stringify(usage));
