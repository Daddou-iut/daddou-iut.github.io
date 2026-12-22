/**
 * scene.js — ce que le détecteur d'objets a vu, traduit en informations utiles :
 * de quel côté, à quelle distance, quel est l'obstacle le plus dangereux, et la phrase
 * « Devant toi : une chaise en face, à environ 2 mètres ; deux personnes à gauche. »
 *
 * Fonctions pures (aucun DOM, aucun son) : faciles à tester.
 */

import { OBJETS } from './objets.js';

const DEG = Math.PI / 180;

/**
 * Champ de vision supposé du GRAND côté de l'image. Les caméras de téléphone et les
 * webcams sont presque toutes entre 60° et 70° : l'erreur sur la distance reste d'environ 15 %.
 */
const CHAMP_GRAND_COTE = 65 * DEG;
/** En dessous, l'IA se trompe trop souvent pour qu'on le dise à voix haute. */
const SCORE_MIN = 0.45;
/** Les bips commencent à 3 m. Plus loin, ce n'est pas encore un danger. */
export const PORTEE_BIPS = 3;

/**
 * Transforme les détections MediaPipe en objets « utiles ».
 * miroir : image de la caméra avant (on remet la gauche de l'utilisateur à gauche).
 * uneSeule : PC à une seule webcam. La personne qui remplit l'image est alors
 * l'utilisateur lui-même : on l'ignore, sinon on lui dirait qu'il est devant lui.
 */
export function lireScene(detections, largeur, hauteur, { miroir = false, uneSeule = false } = {}) {
  const focale = Math.max(largeur, hauteur) / 2 / Math.tan(CHAMP_GRAND_COTE / 2); // en pixels
  const objets = [];
  for (const d of detections) {
    const categorie = d.categories?.[0];
    const b = d.boundingBox;
    if (!categorie || !b || categorie.score < SCORE_MIN) continue;
    const info = OBJETS[categorie.categoryName];
    if (!info) continue;
    const l = b.width / largeur, h = b.height / hauteur;
    let x = b.originX / largeur;
    if (miroir) x = 1 - x - l;
    if (uneSeule && categorie.categoryName === 'person' && h > 0.55) continue;
    // Angle horizontal du centre de l'objet : > 0 à droite.
    const azimut = Math.atan2((x + l / 2 - 0.5) * largeur, focale);
    // Distance par la taille apparente (modèle du sténopé) :
    //   distance ≈ hauteur réelle × focale / hauteur dans l'image.
    // Un objet coupé par le bord de l'image paraît plus petit qu'il n'est : il est en
    // réalité PLUS PRÈS que l'estimation. Pour des bips d'alerte, c'est le bon sens d'erreur
    // à corriger : on le rapproche un peu.
    let distance = info.hauteur ? (info.hauteur * focale) / Math.max(1, b.height) : null;
    const coupe = b.originY + b.height > hauteur * 0.97 || b.originY < hauteur * 0.03;
    if (distance !== null && coupe) distance *= 0.8;
    objets.push({
      cle: categorie.categoryName, ...info, score: categorie.score,
      boite: { x, y: b.originY / hauteur, l, h }, azimut, distance, obstacle: Boolean(info.hauteur),
    });
  }
  return objets;
}

/**
 * L'obstacle qui mérite les bips : le plus proche, en donnant plus de poids à ce qui est
 * dans l'axe de marche (un banc à 2 m droit devant compte plus qu'un banc à 1,5 m sur le côté).
 */
export function obstaclePrincipal(objets) {
  let meilleur = null, danger = Infinity;
  for (const o of objets) {
    if (!o.obstacle || o.distance > PORTEE_BIPS) continue;
    const d = o.distance * (1 + Math.abs(o.azimut) / (25 * DEG));
    if (d < danger) { danger = d; meilleur = o; }
  }
  return meilleur;
}

/* ---------- Suivi dans le temps : les détections clignotent, les bips ne doivent pas ---------- */

/**
 * On garde l'obstacle un moment après sa dernière détection : l'IA le « rate » parfois une image.
 * 0,7 s au minimum ; main.js l'allonge (s.persistance) sur un appareil lent, où deux analyses
 * d'objets peuvent être espacées de plus d'une seconde : sinon les bips se couperaient entre deux.
 */
const PERSISTANCE = 700; // ms

export function creerSuivi() {
  return { objet: null, distance: 0, azimut: 0, vuLe: -Infinity, persistance: PERSISTANCE };
}

/** Nouvelle analyse : lissage si c'est le même obstacle, bascule si un autre est nettement plus près. */
export function suivre(s, o, t) {
  if (!o) return;
  const frais = t - s.vuLe < s.persistance;
  if (frais && s.objet && o.cle !== s.objet.cle && o.distance > s.distance - 0.3) return;
  if (frais && s.objet?.cle === o.cle) {
    s.distance += (o.distance - s.distance) * 0.5;
    s.azimut += (o.azimut - s.azimut) * 0.5;
  } else {
    s.distance = o.distance;
    s.azimut = o.azimut;
  }
  s.objet = o;
  s.vuLe = t;
}

/** L'obstacle suivi, s'il est encore d'actualité. */
export function obstacleActuel(s, t) {
  return s.objet && t - s.vuLe < s.persistance ? s : null;
}

/* ---------- Mise en mots ---------- */

const NOMBRES = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];

/** « une chaise », « deux personnes », « trois bus ». */
export function compter(n, objet) {
  if (n === 1) return `${objet.genre === 'f' ? 'une' : 'un'} ${objet.nom}`;
  return `${NOMBRES[n] ?? n} ${objet.pluriel ?? `${objet.nom}s`}`;
}

/** Le côté, vu par l'utilisateur. */
export function cote(azimut) {
  if (azimut < -12 * DEG) return 'à gauche';
  if (azimut > 12 * DEG) return 'à droite';
  return 'en face';
}

/** « à environ 2 mètres », « tout près », ou rien si on ne sait pas estimer. */
export function distanceTexte(d) {
  if (d === null || d === undefined) return '';
  if (d < 0.8) return 'tout près';
  const n = Math.round(d);
  return `à environ ${n} mètre${n > 1 ? 's' : ''}`;
}

function mediane(valeurs) {
  const v = [...valeurs].sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

/**
 * La phrase de « Qu'est-ce qu'il y a devant moi ? », à partir de plusieurs analyses
 * successives (environ 1 s). Pour chaque sorte d'objet et chaque côté, on garde le plus
 * grand nombre vu sur UNE image : la même chaise vue 6 fois ne compte que pour une.
 * Un objet vu une seule fois sur plusieurs images est probablement une erreur de l'IA.
 */
export function decrireScene(images) {
  const groupes = new Map();
  for (const objets of images) {
    const parImage = new Map();
    for (const o of objets) {
      const cle = `${o.cle}|${cote(o.azimut)}`;
      const g = parImage.get(cle) ?? { objet: o, n: 0, distances: [] };
      g.n++;
      if (o.distance !== null) g.distances.push(o.distance);
      parImage.set(cle, g);
    }
    for (const [cle, g] of parImage) {
      const total = groupes.get(cle) ?? { objet: g.objet, n: 0, distances: [], vues: 0 };
      total.n = Math.max(total.n, g.n);
      total.distances.push(...g.distances);
      total.vues++;
      groupes.set(cle, total);
    }
  }
  const vuesMin = images.length >= 3 ? 2 : 1;
  const liste = [...groupes.values()]
    .filter((g) => g.vues >= vuesMin)
    .map((g) => ({ ...g, distance: g.distances.length ? mediane(g.distances) : null }))
    .sort((a, b) => (a.distance ?? 99) - (b.distance ?? 99));
  if (!liste.length) return "Je ne reconnais rien devant toi. Tourne un peu le téléphone, ou recule d'un pas.";
  const morceaux = liste.slice(0, 5).map((g) => {
    const d = distanceTexte(g.distance);
    return `${compter(g.n, g.objet)} ${cote(g.objet.azimut)}${d ? `, ${d}` : ''}`;
  });
  return `Devant toi : ${morceaux.join(' ; ')}.`;
}

/** Alerte vocale d'obstacle proche : « Attention, une chaise juste devant toi. » */
export function alerte(objet, azimut) {
  const ou = { 'en face': 'juste devant toi', 'à gauche': 'sur ta gauche', 'à droite': 'sur ta droite' }[cote(azimut)];
  return `Attention, ${compter(1, objet)} ${ou}.`;
}
