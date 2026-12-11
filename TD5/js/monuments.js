/**
 * monuments.js — la "base de données" du projet.
 *
 * Chaque monument correspond à UNE classe du modèle Teachable Machine.
 * Le lien entre les deux se fait par l'`id` : le nom de la classe dans
 * Teachable Machine est "normalisé" (minuscules, sans accents, espaces → _)
 * puis comparé à l'id. Exemple : la classe "La Mecque" devient "la_mecque".
 *
 * Pourquoi des coordonnées en dur plutôt que celles de Wikipédia ?
 * L'app reste utilisable même si Wikipédia ne répond pas (réseau du campus,
 * API en panne…). Wikipédia ne sert qu'à enrichir la fiche (photo, résumé).
 *
 * Champs :
 *   id          identifiant = nom normalisé de la classe Teachable Machine
 *   nom         nom affiché
 *   ville       ville du monument
 *   lat, lon    coordonnées en degrés décimaux (WGS84, comme le GPS)
 *   pays        code ISO 3166-1 alpha-2 en minuscules (pour flagcdn, comme au TD3)
 *   wiki        titre exact de l'article sur fr.wikipedia.org
 *   description texte de secours si Wikipédia est injoignable
 */
export const MONUMENTS = [
  {
    id: 'tour_eiffel',
    nom: 'Tour Eiffel',
    ville: 'Paris',
    lat: 48.8584, lon: 2.2945,
    pays: 'fr',
    wiki: 'Tour Eiffel',
    description: "Tour en fer de 330 m construite par Gustave Eiffel pour l'Exposition universelle de 1889."
  },
  {
    id: 'colisee',
    nom: 'Colisée',
    ville: 'Rome',
    lat: 41.8902, lon: 12.4922,
    pays: 'it',
    wiki: 'Colisée',
    description: "Amphithéâtre romain du Ier siècle, le plus grand jamais construit dans l'Empire."
  },
  {
    id: 'statue_de_la_liberte',
    nom: 'Statue de la Liberté',
    ville: 'New York',
    lat: 40.6892, lon: -74.0445,
    pays: 'us',
    wiki: 'Statue de la Liberté',
    description: "Statue offerte par la France aux États-Unis, inaugurée en 1886 à l'entrée du port de New York."
  },
  {
    id: 'big_ben',
    nom: 'Big Ben',
    ville: 'Londres',
    lat: 51.5007, lon: -0.1246,
    pays: 'gb',
    wiki: 'Big Ben',
    description: "Surnom de la grande cloche de la tour de l'horloge du palais de Westminster."
  },
  {
    id: 'taj_mahal',
    nom: 'Taj Mahal',
    ville: 'Agra',
    lat: 27.1751, lon: 78.0421,
    pays: 'in',
    wiki: 'Taj Mahal',
    description: 'Mausolée de marbre blanc construit au XVIIe siècle à Agra, en Inde.'
  },
  {
    id: 'la_mecque',
    nom: 'La Mecque (Masjid al-Haram)',
    ville: 'La Mecque',
    // Coordonnées de la Kaaba, au centre de la mosquée
    lat: 21.4225, lon: 39.8262,
    pays: 'sa',
    wiki: 'Mosquée al-Harâm',
    description: "Grande mosquée de La Mecque, qui abrite la Kaaba : c'est le premier lieu saint de l'islam."
  }
];

/** Nom de la classe "rien de connu" dans Teachable Machine (après normalisation). */
export const ID_RIEN = 'rien';

/**
 * Transforme un texte en identifiant comparable.
 * "Statue de la Liberté" → "statue_de_la_liberte"
 * NFD sépare les lettres de leurs accents, puis on supprime les accents.
 */
export function normaliser(texte) {
  return String(texte)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

/** Retourne le monument correspondant à un label de l'IA (ou à un id), sinon null. */
export function trouverMonument(label) {
  const id = normaliser(label);
  return MONUMENTS.find(m => m.id === id) ?? null;
}
