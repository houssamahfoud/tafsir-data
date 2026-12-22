// Sources of the per-passage "author syntheses": short AI summaries, in our
// own words, of two modern commentaries that cannot be republished:
//   - Sayyid Qutb, Fi Zilal al-Qur'an (Dar al-Shuruq edition), read from a
//     clone of https://github.com/libarabia/qutb-fi_zilal_alquran (one
//     Markdown file per printed page);
//   - al-Sha'rawi, Tafsir al-Sha'rawi (Quranpedia data dump), read from the
//     files removed from this repository in 0202422, extracted to a folder.
// Neither text is ever written to this repository: only the summaries are.
// The passages are Qutb's own divisions (313 groups of verses); al-Sha'rawi
// is summarised over the same passages, for the surahs he covers in full.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export const AUTHORS = {
  qutb: { author: 'Sayyid Qutb', work: "Fi Zilal al-Qur'an", workAr: 'في ظلال القرآن' },
  shaarawi: { author: "Muhammad Mutawalli al-Sha'rawi", work: "Tafsir al-Sha'rawi", workAr: 'تفسير الشعراوي' },
};

// al-Sha'rawi's text is complete only up to surah 53.
export const SHAARAWI_LAST_SURAH = 53;

const MARKER = /\[سورة [^(\]]*\((\d+)\)\s*:\s*(?:الآيات|الآية)\s*(\d+)(?:\s*الى\s*(\d+))?\\?\]/g;
const PAGE = /الجزء: (\d+) ¦ الصفحة: (\d+)/;

// Qutb's passages in reading order: [{ surah, from, to, text }]. The book's
// own preface (before the first passage, partly by Muhammad Qutb) is left out.
// The introduction of each surah, printed before its first passage, is moved
// from the end of the previous passage to the start of the next one.
export async function qutbPassages(dir) {
  const pages = [];
  for (const name of (await readdir(dir)).filter((f) => /^P\d+\.md$/.test(f))) {
    const text = await readFile(path.join(dir, name), 'utf8');
    const m = text.match(PAGE);
    pages.push({ key: m ? Number(m[1]) * 10000 + Number(m[2]) : 0, text });
  }
  pages.sort((a, b) => a.key - b.key);
  const full = pages
    .map((p) => p.text.replace(/-{10,}/g, '').replace(new RegExp(PAGE.source, 'g'), ''))
    .join('\n');

  const marks = [...full.matchAll(MARKER)];
  const passages = marks.map((m, i) => ({
    surah: Number(m[1]),
    from: Number(m[2]),
    to: Number(m[3] ?? m[2]),
    text: full.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : full.length),
  }));
  for (let i = 0; i + 1 < passages.length; i++) {
    const next = passages[i + 1];
    if (next.surah === passages[i].surah) continue;
    const header = passages[i].text.search(new RegExp(`\\(${next.surah}\\)\\s*سورة`));
    if (header > 0) {
      next.text = passages[i].text.slice(header) + '\n' + next.text;
      passages[i].text = passages[i].text.slice(0, header);
    }
  }
  return passages.map((p) => ({ ...p, text: tidy(p.text) }));
}

// al-Sha'rawi's commentary on verses from..to of a surah, each distinct text
// once, or '' when he has nothing on them.
export async function shaarawiText(dir, surah, from, to) {
  if (surah > SHAARAWI_LAST_SURAH) return '';
  let entries;
  try {
    entries = JSON.parse(await readFile(path.join(dir, `${surah}.json`), 'utf8'));
  } catch {
    return '';
  }
  const seen = new Set();
  const parts = [];
  for (const e of entries) {
    const text = (e.text ?? '').trim();
    if (e.ayah < from || e.ayah > to || !text || seen.has(text)) continue;
    seen.add(text);
    parts.push(text);
  }
  return tidy(parts.join('\n\n'));
}

function tidy(text) {
  return text
    .replace(/\\([[\]!*_])/g, '$1')
    .replace(/^\\$/gm, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
