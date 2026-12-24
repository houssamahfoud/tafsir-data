# tafsir-data

Données de l'app Tafsir : traductions des tafsirs (arabe, français, anglais) et synthèse par verset, produites avec l'API Claude d'Anthropic.

## Contenu

| Dossier | Contenu |
| --- | --- |
| `translations/<langue>/<tafsir>/<sourate>.json` | Traduction d'un tafsir pour une sourate : un texte par verset |
| `synthesis/<sourate>.json` | Synthèse de tous les tafsirs, verset par verset : `{ "ar": [...], "fr": [...], "en": [...] }` |
| `summaries.json` | Présentation de chaque sourate en trois phrases : `{ "ar": [...], "fr": [...], "en": [...] }` (index = sourate − 1) |
| `authors/<sourate>.json` | Synthèses courtes (IA, non officielles) de Sayyid Qutb, d'al-Sha'rawi, d'Ibn 'Ashur et d'al-Shinqiti, par passage : `{ "qutb": [{ "from", "to", "ar", "fr", "en" }], "shaarawi": [...], "ibnashur": [...], "shinqiti": [...] }`. Leurs textes ne sont jamais publiés ici (voir `pipeline/authors.mjs`). |
| `originals/<tafsir>/<sourate>.json` | Textes originaux absents de spa5k/tafsir_api, au même format |
| `jobs/` | Suivi des lots envoyés à l'API |
| `pilot/` | Essais de comparaison entre modèles (non utilisés par l'app) |
| `pipeline/` | Scripts de traduction et de synthèse |

Les textes originaux viennent de [spa5k/tafsir_api](https://github.com/spa5k/tafsir_api). Les traductions et synthèses sont générées par IA et doivent être relues.

Les tafsirs d'Ibn 'Uthaymin, d'al-Jaza'iri et d'al-Sha'rawi, ainsi qu'al-Tafsir al-Muyassar, ne sont plus traduits : ils sont encore protégés et leurs ayants droit n'ont pas autorisé la traduction. Fi Zilal al-Qur'an (traduction ourdou) est retiré en attendant une autorisation ; pour le remettre, annuler le commit « Withhold Fi Zilal » (`git revert`). Pour la même raison, Adwa' al-Bayan s'arrête à la sourate 58 (la suite est l'œuvre de 'Atiyya Salim, mort en 1999).

Al-Tahrir wa al-Tanwir (Ibn 'Ashur) et Adwa' al-Bayan (al-Shinqiti) ne sont plus traduits ni publiés ici : leurs auteurs sont morts en 1973-1974 et leurs textes peuvent encore être protégés dans certains pays (États-Unis notamment). L'app montre à la place une courte synthèse de chacun (dossier `authors/`). Ils servent toujours à la synthèse par verset.

## Lancer une traduction

1. Ajouter le secret `ANTHROPIC_API_KEY` (Settings → Secrets and variables → Actions).
2. Actions → **Submit translations** → Run workflow : choisir les sourates et le modèle.
3. Le workflow **Collect results** récupère les résultats toutes les 30 minutes et les publie ici.
