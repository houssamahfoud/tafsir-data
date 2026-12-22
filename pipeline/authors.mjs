// Sources of the per-passage "author syntheses": short AI summaries, in our
// own words, of two modern commentaries that cannot be republished:
//   - Sayyid Qutb, Fi Zilal al-Qur'an (Dar al-Shuruq edition), read from a
//     clone of https://github.com/libarabia/qutb-fi_zilal_alquran (one
//     Markdown file per printed page);
//   - al-Sha'rawi, Tafsir al-Sha'rawi (Quranpedia data dump), read from the
//     files removed from this repository in 0202422, extracted to a folder;
//     for surahs 54-60, which that dump lacks, the OCR text of the printed
//     edition on archive.org (see shaarawi-archive.json), downloaded to a
//     folder by the workflow.
// Neither text is ever written to this repository: only the summaries are.
// The passages are Qutb's own divisions (313 groups of verses); al-Sha'rawi
// is summarised over the same passages, for the surahs he covers in full.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export const AUTHORS = {
  qutb: { author: 'Sayyid Qutb', work: "Fi Zilal al-Qur'an", workAr: 'في ظلال القرآن' },
  shaarawi: { author: "Muhammad Mutawalli al-Sha'rawi", work: "Tafsir al-Sha'rawi", workAr: 'تفسير الشعراوي' },
};

// The Quranpedia dump is complete only up to surah 53. The printed edition
// (Akhbar al-Youm) goes on, and al-Sha'rawi's own commentary stops at the end
// of surah 60: a publisher's note there says he died at that point, and that
// everything after it (surahs 61-114) was written by the editors "in his
// style", from his recordings and other tafsirs. That part is not his own
// text, and the separate Juz' 'Amma part even copies Sayyid Qutb, so it is
// left out.
export const SHAARAWI_LAST_SURAH = 60;
const QURANPEDIA_LAST_SURAH = 53;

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
export async function shaarawiText(dir, surah, from, to, archiveDir) {
  if (surah > SHAARAWI_LAST_SURAH) return '';
  if (surah > QURANPEDIA_LAST_SURAH) return archiveDir ? shaarawiArchiveText(archiveDir, surah, from, to) : '';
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

// Surahs 54-60 from the archive.org OCR text: each part runs from its start
// anchor (or the start of its file) to its own end anchor if it has one (the
// publisher's note after surah 59), else to the next part of the same file
// (or the final end anchor, or the end of the file). The OCR is noisy but readable.
export const SHAARAWI_ARCHIVE = JSON.parse(
  await readFile(new URL('./shaarawi-archive.json', import.meta.url), 'utf8'),
);

const archiveFiles = new Map();
async function shaarawiArchiveText(dir, surah, from, to) {
  const { files, parts, end } = SHAARAWI_ARCHIVE;
  const texts = [];
  for (const [i, part] of parts.entries()) {
    if (part.surah !== surah || part.to < from || part.from > to) continue;
    const name = files[part.file];
    if (!archiveFiles.has(name)) archiveFiles.set(name, await readFile(path.join(dir, name), 'utf8'));
    const file = archiveFiles.get(name);
    const find = (anchor) => {
      const at = file.indexOf(anchor);
      if (at < 0 || file.indexOf(anchor, at + 1) >= 0) throw new Error(`al-Sha'rawi anchor not found once in ${name}`);
      return at;
    };
    const next = parts[i + 1]?.file === part.file ? parts[i + 1] : null;
    const start = part.start === null ? 0 : find(part.start);
    const stop = part.end
      ? find(part.end)
      : next
        ? find(next.start)
        : end.file === part.file
          ? find(end.anchor)
          : file.length;
    texts.push(file.slice(start, stop));
  }
  return tidy(texts.join('\n\n'));
}

function tidy(text) {
  return text
    .replace(/\\([[\]!*_])/g, '$1')
    .replace(/^\\$/gm, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
