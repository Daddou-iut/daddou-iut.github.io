/**
 * couleur.js — « De quelle couleur est-ce ? » : la couleur dominante au centre de l'image.
 *
 * Savoir la couleur d'un vêtement est un vrai problème au quotidien pour une personne
 * aveugle (assortir une tenue, trier le linge). On compte la couleur de chaque pixel du
 * carré central, et on dit celle qui revient le plus.
 *
 * On travaille en TSL (teinte, saturation, luminosité) plutôt qu'en RVB : la teinte dit
 * « bleu » ou « rouge » quelle que soit la lumière, la luminosité dit « clair » ou « foncé »,
 * et une saturation faible veut dire gris, blanc ou noir.
 * Limite : une lumière très jaune (ampoule) ou très faible fausse le résultat.
 */

/**
 * RVB (0-255) → teinte (0-360), saturation (0-1), luminosité (0-1), et « chroma » (0-1) :
 * l'écart entre la composante la plus forte et la plus faible, c'est-à-dire la vivacité
 * réelle. La saturation TSL, elle, gonfle près du blanc : un beige y paraît « saturé ».
 */
function tsl(r, v, b) {
  r /= 255; v /= 255; b /= 255;
  const max = Math.max(r, v, b), min = Math.min(r, v, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l, 0];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (v - b) / d + (v < b ? 6 : 0);
  else if (max === v) h = (b - r) / d + 2;
  else h = (r - v) / d + 4;
  return [h * 60, s, l, d];
}

/** Nom de la couleur d'un pixel. Les seuils ont été réglés sur des photos d'objets courants. */
function nommer(h, s, l, c) {
  if (l < 0.12) return 'noir';
  if (l > 0.9 && c < 0.2) return 'blanc';
  if (s < 0.18 || c < 0.08) return l > 0.75 ? 'blanc' : l < 0.22 ? 'noir' : 'gris';
  if (h >= 15 && h < 50 && l < 0.4) return 'marron';
  if (h >= 20 && h < 60 && l >= 0.6 && c < 0.35) return 'beige';
  if (h < 12 || h >= 340) return l > 0.72 ? 'rose' : 'rouge';
  if (h < 40) return 'orange';
  if (h < 68) return 'jaune';
  if (h < 160) return 'vert';
  if (h < 195) return 'turquoise';
  if (h < 255) return 'bleu';
  if (h < 290) return 'violet';
  return 'rose';
}

/**
 * « bleu foncé », « vert clair »… (invariable : on dit « une veste bleu foncé »).
 * Pas de nuance pour les couleurs qui sont déjà une nuance (le marron est un orange foncé).
 */
function nuance(nom, l) {
  if (['noir', 'blanc', 'beige', 'marron'].includes(nom)) return nom;
  if (l < 0.3) return `${nom} foncé`;
  if (l > 0.68) return `${nom} clair`;
  return nom;
}

/** « du rouge », « de l'orange ». */
function partitif(nom) {
  return /^[aeiouyéèê]/i.test(nom) ? `de l'${nom}` : `du ${nom}`;
}

/**
 * imageData : pixels du carré central (ImageData d'un canvas).
 * Renvoie { texte, nom, rgb } où rgb est la couleur moyenne de la couleur gagnante
 * (pour l'afficher aux personnes voyantes).
 */
export function couleurDominante(imageData) {
  const comptes = new Map();
  const p = imageData.data;
  let total = 0;
  // Un pixel sur deux suffit, et divise le calcul par deux.
  for (let i = 0; i < p.length; i += 8) {
    const [h, s, l, chroma] = tsl(p[i], p[i + 1], p[i + 2]);
    const nom = nommer(h, s, l, chroma);
    const c = comptes.get(nom) ?? { n: 0, l: 0, r: 0, v: 0, b: 0 };
    c.n++;
    c.l += l;
    c.r += p[i]; c.v += p[i + 1]; c.b += p[i + 2];
    comptes.set(nom, c);
    total++;
  }
  const tri = [...comptes.entries()].sort((a, b) => b[1].n - a[1].n);
  if (!tri.length) return { texte: "Je n'arrive pas à voir la couleur.", nom: null, rgb: null };
  const [nom, c] = tri[0];
  let texte = `C'est plutôt ${nuance(nom, c.l / c.n)}`;
  const second = tri[1];
  if (second && second[1].n / total > 0.25) texte += `, avec ${partitif(nuance(second[0], second[1].l / second[1].n))}`;
  return {
    texte: `${texte}.`,
    nom,
    rgb: [c.r / c.n, c.v / c.n, c.b / c.n].map(Math.round),
  };
}
