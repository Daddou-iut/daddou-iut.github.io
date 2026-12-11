/**
 * wiki.js — récupère la fiche d'un monument sur Wikipédia (API REST).
 *
 * Même principe que les API REST des TD1/TD3 : un fetch, puis on lit le JSON.
 * Endpoint : https://fr.wikipedia.org/api/rest_v1/page/summary/{titre}
 *   - pas de clé API ;
 *   - autorisé en CORS (appelable depuis n'importe quel site) ;
 *   - suit les redirections (ex. "Masjid al-Haram" → "Mosquée al-Harâm").
 * Champs utilisés : title, extract, thumbnail.source, content_urls.desktop.page
 */

const URL_API = 'https://fr.wikipedia.org/api/rest_v1/page/summary/';
const DELAI_MAX_MS = 5000;

/**
 * Cache en mémoire : rescanner le même monument ne refait pas de requête.
 * Une Map garde une entrée par id de monument.
 */
const cache = new Map();

/**
 * @param {object} monument un élément de MONUMENTS
 * @returns {Promise<{titre:string, resume:string, image:string|null, lien:string, horsLigne:boolean}>}
 */
export async function chargerFiche(monument) {
  if (cache.has(monument.id)) return cache.get(monument.id);

  const titreUrl = encodeURIComponent(monument.wiki.replaceAll(' ', '_'));
  const lienPage = `https://fr.wikipedia.org/wiki/${titreUrl}`;

  try {
    // AbortSignal.timeout : on abandonne au bout de 5 s plutôt que d'attendre indéfiniment
    const reponse = await fetch(URL_API + titreUrl, { signal: AbortSignal.timeout(DELAI_MAX_MS) });
    if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
    const donnees = await reponse.json();

    const fiche = {
      titre: donnees.title ?? monument.nom,
      resume: donnees.extract || monument.description,
      image: donnees.thumbnail?.source ?? null,
      lien: donnees.content_urls?.desktop?.page ?? lienPage,
      horsLigne: false
    };
    cache.set(monument.id, fiche); // on ne met en cache que les réussites
    return fiche;
  } catch (erreur) {
    console.warn('Wikipédia injoignable, fiche de secours utilisée :', erreur.message);
    return {
      titre: monument.nom,
      resume: monument.description,
      image: null,
      lien: lienPage,
      horsLigne: true
    };
  }
}
