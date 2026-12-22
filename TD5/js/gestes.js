/**
 * gestes.js — traduit la main vue par l'IA en commandes.
 *
 *   👋 balayer vers la droite / la gauche → option suivante / précédente
 *   👍 pouce levé        → valider
 *   ✊ poing fermé       → stop (la voix se tait)
 *   ☝️ index levé        → répéter
 *   ✌️ V                 → retourner la caméra
 *   🤟 « je t'aime »     → aide
 *
 * BALAYER : on découpe l'image en trois bandes (gauche, centre, droite, vues par
 * l'utilisateur). Un balayage compte quand la main PART DU CENTRE et entre dans une bande
 * du côté. Le retour de la main vers le centre ne compte pas : sinon chaque « suivant »
 * serait aussitôt suivi d'un « précédent ». Une main qui apparaît directement sur le côté
 * ne compte pas non plus : il faut d'abord la ramener au milieu.
 *
 * GESTES FIXES : ils doivent être tenus un moment (400 à 700 ms) et ne se déclenchent
 * qu'une fois. Pour recommencer, il faut changer de geste. Un geste vu au passage, le
 * temps d'une image, ne fait donc rien.
 */

const FIXES = {
  Thumb_Up: { commande: 'valider', maintien: 500 },
  Closed_Fist: { commande: 'stop', maintien: 400 },
  Pointing_Up: { commande: 'repeter', maintien: 600 },
  Victory: { commande: 'camera', maintien: 600 },
  ILoveYou: { commande: 'aide', maintien: 700 },
};
const SCORE_MIN = 0.55;

/** Bandes, avec un écart entre elles (hystérésis) : une main qui tremble à la limite ne « clignote » pas. */
const DROITE = 0.66, GAUCHE = 0.34;
const CENTRE_MIN = 0.4, CENTRE_MAX = 0.6;

/** Main absente plus longtemps que ça : perdue. main.js l'allonge si l'IA analyse lentement. */
const TOLERANCE = 400; // ms

export function creerGestes() {
  return {
    presente: false, vueLe: -Infinity, tolerance: TOLERANCE,
    x: 0.5, bande: null,
    geste: null, depuis: 0, declenche: false,
    evenements: [],
  };
}

/** À appeler après une bascule de caméra : on repart de zéro. */
export function oublierMain(g) {
  Object.assign(g, { presente: false, bande: null, geste: null, declenche: false });
}

/**
 * Une nouvelle analyse de la main.
 * miroir : vrai pour une caméra tournée vers l'utilisateur. Elle le voit de face, donc
 * sa main droite apparaît à GAUCHE de l'image. On remet tout dans le sens de l'utilisateur.
 */
export function observerMain(g, main, t, miroir) {
  if (!main.presente) return;
  g.vueLe = t;
  if (!g.presente) {
    g.presente = true;
    g.bande = null;
    g.evenements.push('mainVue');
  }
  const x = miroir ? 1 - main.x : main.x;
  // Lissage léger : le centre de la paume tremble de quelques pixels d'une image à l'autre.
  g.x = g.bande === null ? x : g.x + (x - g.x) * 0.6;

  const geste = main.geste !== 'None' && main.score >= SCORE_MIN ? main.geste : null;
  if (geste !== g.geste) {
    g.geste = geste;
    g.depuis = t;
    g.declenche = false;
  }
  const fixe = FIXES[geste];
  if (fixe && !g.declenche && t - g.depuis >= fixe.maintien) {
    g.declenche = true;
    g.evenements.push(fixe.commande);
  }

  let bande = g.bande;
  if (g.x > DROITE) bande = 'droite';
  else if (g.x < GAUCHE) bande = 'gauche';
  else if (g.x > CENTRE_MIN && g.x < CENTRE_MAX) bande = 'centre';
  // Pendant qu'on tient un geste fixe (pouce, V…), la main peut dériver : ce n'est pas un balayage.
  const tientUnGeste = fixe && t - g.depuis > 200;
  if (bande !== g.bande) {
    if (g.bande === 'centre' && !tientUnGeste) {
      if (bande === 'droite') g.evenements.push('suivant');
      if (bande === 'gauche') g.evenements.push('precedent');
    }
    g.bande = bande;
  }
}

/** Les commandes en attente (et la détection d'une main perdue). */
export function lireGestes(g, t) {
  const evenements = g.evenements;
  g.evenements = [];
  if (g.presente && t - g.vueLe > g.tolerance) {
    oublierMain(g);
    evenements.push('mainPerdue');
  }
  return evenements;
}

/** Pour l'affichage (personnes voyantes) : ce que l'IA comprend de la main. */
export function etatTexte(g) {
  if (!g.presente) return 'Main non détectée';
  const noms = {
    Thumb_Up: '👍 Pouce levé : valider',
    Closed_Fist: '✊ Poing : stop',
    Pointing_Up: '☝️ Index : répéter',
    Victory: '✌️ V : caméra',
    ILoveYou: '🤟 Aide',
    Open_Palm: '✋ Main ouverte',
  };
  const ou = { gauche: '← à gauche', centre: 'au centre', droite: 'à droite →' }[g.bande] ?? 'ramène-la au centre';
  return `${noms[g.geste] ?? '🖐️ Main vue'} · ${ou}`;
}
