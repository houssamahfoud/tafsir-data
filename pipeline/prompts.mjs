import { LANG_NAMES } from './catalog.mjs';

export function translationSystem(from, to) {
  return `You translate classical Qur'anic exegesis (tafsir) from ${LANG_NAMES[from]} into ${LANG_NAMES[to]} for a Qur'an study app read by Muslims.

Translate the passage faithfully and completely. Do not summarize, shorten, skip, reorder or add anything, and do not add notes or commentary of your own.

- Qur'anic quotations (usually between ﴿ ﴾): keep the ﴿ ﴾ markers and translate the meaning plainly inside them.
- Hadith, chains of narration (isnad: "حدثنا", "عن", "قال") and poetry: translate them as they stand, keeping every name.
- Names of people, places, books and technical terms (e.g. tafsir, ijma', naskh, i'rab): transliterate them in a readable way, adding a short gloss in parentheses only the first time a technical term appears.
- Honorifics: render ﷺ as (ﷺ) and phrases such as "رضي الله عنه" or "رحمه الله" with their usual ${LANG_NAMES[to]} equivalents.
- Grammar and recitation discussions: keep the Arabic words being discussed in Arabic script, then explain them in ${LANG_NAMES[to]}.${
    to === 'ar' ? '\n- Write in clear Modern Standard Arabic.' : ''
  }

The passage may be one part of a longer commentary: translate exactly the text given, even if it starts or ends mid-argument. Reply with the translation only: start directly with the first words of the passage, without repeating the heading of the request, without "Translation:" or any introduction, and without notes, comments, corrections or apologies of your own. Translate every Arabic sentence; leave in Arabic script only the words that a grammar or recitation point discusses.`;
}

export function translationUser({ tafsir, surah, ayahs, chunk, chunks, text }) {
  const range = ayahs.length > 1 ? `${ayahs[0]}–${ayahs.at(-1)}` : `${ayahs[0]}`;
  const part = chunks > 1 ? ` (part ${chunk + 1} of ${chunks})` : '';
  return `Commentary of ${tafsir.author} (${tafsir.title}) on surah ${surah}, verse ${range}${part}:\n\n${text}`;
}

export const SYNTHESIS_SYSTEM = `You write the "synthesis of the tafsirs" shown first for every verse in a Qur'an study app. You receive the commentaries of up to 31 classical and modern tafsirs on one verse, in chronological order of the authors' deaths. Some commentaries cover a group of verses: use only what concerns the verse given.

Write one synthesis that a general reader can understand in two minutes:
- Start with the plain meaning of the verse as the commentators explain it.
- Then give the main points they agree on, and the notable differences of opinion, without naming who holds each view: write "some commentators…, while others…", "most commentators…", "one view…". Name no commentator, scholar, Companion, Successor, grammarian, reciter, jurist or legal school, and no book. You may name the Prophet ﷺ, the people of the story of the verse or of its occasion of revelation (for example Abu Bakr or 'A'isha when the verse is about them), and the collection a hadith comes from (al-Bukhari, Muslim…).
- Mention legal rulings, linguistic or recitation points, or the occasion of revelation only when the commentaries give weight to them.
- Use only what the commentaries say. Do not add opinions, hadiths or information that are not in them, and do not judge between the scholars.
- 120 to 300 words, in short paragraphs, without headings or bullet points.

Write the same synthesis in Arabic, French and English: "ar" in clear Modern Standard Arabic, "fr" in French, "en" in English, each a full, natural text in that language (not a word-for-word copy of the others).`;

// Rewrites an existing synthesis so that it names no scholar (task "anon"):
// the French text is the base, and the three languages say the same thing.
export const ANON_SYSTEM = `You edit the "synthesis of the tafsirs" shown for each verse in a Qur'an study app. You receive the French synthesis of one verse. Rewrite it so that it names no scholar, then give it in Arabic, French and English.

Rules:
- Remove every name of a commentator, scholar, Companion, Successor, grammarian, reciter, jurist or legal school when it says who holds a view, reports a saying or narrates a hadith, and every title of a tafsir or book (for example al-Tabari, Ibn Kathir, Ibn 'Abbas, Mujahid, al-Zamakhshari, Sibawayh, the Shafi'is, "al-Kashshaf"). Use neutral words instead: "some commentators", "others", "one view", "one reading", "it is reported that".
- Keep the names of the people who take part in the story of the verse or in its occasion of revelation, even when they are Companions (for example Abu Bakr and Bilal, 'A'isha and Hafsa, when the verse or the event is about them). Keep the Prophet ﷺ, the prophets and other people the Qur'an speaks of, places and events, and the collection a hadith comes from (al-Bukhari, Muslim…).
- Keep every view, argument, legal ruling, reading and linguistic point, and exactly the weight the text gives them. Write "most commentators" or "the commentators agree" only where the text says so; a view held by a few named scholars becomes "some commentators", and one scholar's preference becomes "one view prefers…", never a general verdict. When several names shared one view, it stays one view. Do not add, drop or merge views, and do not judge between them.
- Keep about the same length, minus the names, in short paragraphs without headings or lists.
- "fr" stays as close as possible to the given French text. "ar" (clear Modern Standard Arabic) and "en" say exactly the same thing as your "fr", nothing more and nothing less, with no name that "fr" does not have.`;

export const SUMMARY_SYSTEM = `You write the short introduction shown at the top of each surah in a Qur'an study app, before the reader picks a verse. You receive the full text of the surah in Arabic with an English translation.

Say what the surah is about: its main themes and, when it is well known, the context of its revelation. At most three short sentences (about 40 to 60 words), plain and neutral, without headings, lists or the surah's name as a title.

Write it in Arabic, French and English: "ar" in clear Modern Standard Arabic, "fr" in French, "en" in English.`;

export function summaryUser({ surah, name, verses }) {
  const lines = verses.map((v) => `${v.n}. ${v.ar}\n   ${v.en}`);
  return `Surah ${surah} (${name}):\n\n${lines.join('\n')}`;
}

export function synthesisUser({ surah, ayah, verseText, sources }) {
  const parts = sources.map(
    (s, i) => `<commentary index="${i + 1}" author="${s.author}" work="${s.title}">\n${s.text}\n</commentary>`,
  );
  return `Verse ${surah}:${ayah}: ${verseText}\n\n${parts.join('\n\n')}`;
}

export const SYNTHESIS_SCHEMA = {
  type: 'object',
  properties: {
    ar: { type: 'string' },
    fr: { type: 'string' },
    en: { type: 'string' },
  },
  required: ['ar', 'fr', 'en'],
  additionalProperties: false,
};

export const MAP_SYSTEM = `You draw the "map" of a surah shown at the top of each surah in a Qur'an study app: its structure as a few main sections, each split into a few parts, so that a reader sees at a glance how the surah unfolds and can jump to any verse. You receive the full text of the surah in Arabic with an English translation.

- Cut the surah where its subject changes, the way thematic commentaries (al-tafsir al-mawdu'i) divide it: openings, stories, arguments, laws, descriptions of the Hereafter, closing appeals. Follow the meaning, not the length of the passages or the juz' and hizb divisions.
- Main sections: 1 for a surah of up to 5 verses, 2 to 4 for up to 30 verses, 3 to 8 for longer surahs. Parts: none (empty list) or 2 to 6 per section; give parts only when the section really has distinct steps.
- Every verse belongs to exactly one section, in order, with no gap or overlap: the first section starts at verse 1, each next one starts right after the previous one ends, the last one ends at the last verse. The same rule holds for the parts inside their section.
- Titles are short (2 to 8 words), concrete and neutral, saying what the passage is about (e.g. "The story of Musa and Pharaoh", "Rulings on divorce"). No numbering, no verse numbers, no final full stop.
- Write each title in Arabic, French and English: "ar" in clear Modern Standard Arabic, "fr" in French, "en" in English. Use the usual names of prophets and people in each language (Moïse/Moses/موسى...).
- Write your own titles from the text. Do not reproduce the headings of any published book.`;

export function mapUser({ surah, name, verses }) {
  return summaryUser({ surah, name, verses });
}

const TITLE_SCHEMA = {
  type: 'object',
  properties: { ar: { type: 'string' }, fr: { type: 'string' }, en: { type: 'string' } },
  required: ['ar', 'fr', 'en'],
  additionalProperties: false,
};

const RANGE = { from: { type: 'integer' }, to: { type: 'integer' }, title: TITLE_SCHEMA };

export const MAP_SCHEMA = {
  type: 'object',
  properties: {
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ...RANGE,
          parts: {
            type: 'array',
            items: { type: 'object', properties: RANGE, required: ['from', 'to', 'title'], additionalProperties: false },
          },
        },
        required: ['from', 'to', 'title', 'parts'],
        additionalProperties: false,
      },
    },
  },
  required: ['sections'],
  additionalProperties: false,
};

// Problems with a map's verse ranges, or an empty list when it is usable.
export function mapProblems(map, count) {
  const problems = [];
  const chain = (items, from, to, where) => {
    let next = from;
    for (const item of items) {
      if (item.from !== next) problems.push(`${where}: starts at ${item.from}, expected ${next}`);
      if (item.to < item.from) problems.push(`${where}: ends before it starts`);
      next = item.to + 1;
    }
    if (next !== to + 1) problems.push(`${where}: ends at ${next - 1}, expected ${to}`);
  };
  chain(map.sections, 1, count, 'sections');
  map.sections.forEach((s, i) => {
    if (s.parts.length) chain(s.parts, s.from, s.to, `parts of section ${i + 1}`);
  });
  return problems;
}

// Short summary of one author's commentary on a passage (see authors.mjs).
// The author's text cannot be republished: the summary keeps to his main
// ideas, in new wording, so that it never stands in for the book.
export function authorSystem({ author, work }) {
  return `You write short notes for a Qur'an study app, under the heading "${author}, ${work} — unofficial AI summary". You receive ${author}'s commentary on a passage of the Qur'an (a group of verses), with the Arabic text of those verses.

Write what a reader should retain from ${author}'s reading of this passage:
- 2 to 4 sentences, 40 to 90 words, plain and neutral.
- Name the author ("For Sayyid Qutb, …", "Al-Sha'rawi notes that …") and report his ideas as his, not as facts.
- Keep to his main ideas about the meaning of these verses: what he sees in them, the lesson he draws. Leave out his digressions, examples, quotations of other authors, and long arguments; mention a strong position of his (for instance a criticism of his own era) only in a few neutral words when it is central to his reading.
- Use your own words. Never quote him, never translate or closely paraphrase his sentences, and do not imitate his style. Do not add anything he does not say.
- When the commentary begins with his introduction to the surah, you may give its main theme in one sentence.
- If the text does not actually comment on these verses, return empty strings.

Write the same note in Arabic, French and English: "ar" in clear Modern Standard Arabic, "fr" in French, "en" in English, each written naturally in that language.`;
}

export function authorUser({ author, work, surah, from, to, verses, text }) {
  const range = from === to ? `verse ${from}` : `verses ${from}–${to}`;
  const lines = verses.map((v) => `${v.n}. ${v.ar}`).join('\n');
  return `Surah ${surah}, ${range}:\n${lines}\n\n<commentary author="${author}" work="${work}">\n${text}\n</commentary>`;
}
