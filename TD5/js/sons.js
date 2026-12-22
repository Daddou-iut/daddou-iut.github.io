/**
 * sons.js — tous les sons, synthétisés avec la Web Audio API (aucun fichier à télécharger).
 *
 * BIPS D'OBSTACLE : graves et doux exprès (220 Hz, attaque adoucie). Un bip aigu, répété
 * pendant qu'on marche, devient vite agressif et fatigant. Ils se lisent comme un radar
 * de recul :
 *   - plus l'obstacle est proche, plus les bips sont rapprochés (1 par seconde à 3 m,
 *     environ 6 par seconde à 1 m) ;
 *   - à moins de 70 cm, ils se fondent en un son continu : « stop » ;
 *   - ils viennent du côté de l'obstacle (son 3D au casque, gauche/droite sur un haut-parleur).
 * Une harmonique à 440 Hz les garde audibles sur le petit haut-parleur d'un téléphone,
 * qui rend mal les graves.
 *
 * Le son 3D : chaque bip passe par un PannerNode « HRTF » (filtres qui imitent la tête et
 * les oreilles). L'auditeur reste au centre, tourné vers -Z ; on place la source autour de lui.
 */

let ctx = null;
let busAlerte = null;
let busInterface = null;
let bruit = null;

const obstacle = { panner: null, actif: false, prochain: 0, continu: null };
let minuteurAttente = null;

/** À appeler DANS un clic : sans geste de l'utilisateur, les navigateurs gardent le son coupé. */
export function initSons() {
  const Contexte = window.AudioContext ?? window.webkitAudioContext;
  if (!Contexte) return false;
  if (!ctx) {
    ctx = new Contexte();
    const compresseur = ctx.createDynamicsCompressor();
    compresseur.connect(ctx.destination);
    busAlerte = ctx.createGain();
    busInterface = ctx.createGain();
    busAlerte.connect(compresseur);
    busInterface.connect(compresseur);
    bruit = creerBruit(1);
    obstacle.panner = creerPanner();
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return true;
}

export function suspendreSons() {
  if (ctx?.state === 'running') ctx.suspend().catch(() => {});
}

export function reprendreSons() {
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
}

/** La voix parle : les bips baissent (sans disparaître : un obstacle reste un obstacle). */
export function baisserPendantVoix(parle) {
  if (!ctx) return;
  busAlerte.gain.setTargetAtTime(parle ? 0.5 : 1, ctx.currentTime, 0.08);
}

/* ---------- Outils ---------- */

function creerBruit(secondes) {
  const tampon = ctx.createBuffer(1, Math.floor(ctx.sampleRate * secondes), ctx.sampleRate);
  const donnees = tampon.getChannelData(0);
  for (let i = 0; i < donnees.length; i++) donnees[i] = Math.random() * 2 - 1;
  return tampon;
}

function creerPanner() {
  const p = ctx.createPanner();
  p.panningModel = 'HRTF';
  p.distanceModel = 'linear';
  p.refDistance = 1;
  p.maxDistance = 10;
  p.rolloffFactor = 0; // le volume ne dépend pas de la distance : c'est le RYTHME qui la dit
  p.connect(busAlerte);
  return p;
}

/** Place la source dans la direction `azimut` (radians, > 0 à droite), à 1,5 m. */
function orienter(panner, azimut) {
  const x = Math.sin(azimut) * 1.5, z = -Math.cos(azimut) * 1.5;
  if (panner.positionX) {
    const t = ctx.currentTime;
    panner.positionX.setTargetAtTime(x, t, 0.05);
    panner.positionY.setTargetAtTime(0, t, 0.05);
    panner.positionZ.setTargetAtTime(z, t, 0.05);
  } else {
    panner.setPosition(x, 0, z);
  }
}

/** Une note : attaque (ms) adoucie au choix, extinction exponentielle. Nœuds déconnectés à la fin. */
function note(sortie, t, frequence, { type = 'sine', volume = 0.3, duree = 0.2, attaque = 0.005, glisse = null } = {}) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(frequence, t);
  if (glisse) o.frequency.exponentialRampToValueAtTime(glisse, t + duree);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(volume, t + attaque);
  env.gain.exponentialRampToValueAtTime(0.0001, t + duree);
  o.connect(env).connect(sortie);
  o.start(t);
  o.stop(t + duree + 0.02);
  o.onended = () => env.disconnect();
}

/* ---------- Bips d'obstacle ---------- */

const FREQ_BIP = 220; // Hz : grave et doux
const DISTANCE_CONTINU = 0.7; // m

function bip(t) {
  // Attaque de 15 ms : le bip « arrive » au lieu de claquer.
  note(obstacle.panner, t, FREQ_BIP, { volume: 0.55, duree: 0.16, attaque: 0.015 });
  note(obstacle.panner, t, FREQ_BIP * 2, { volume: 0.12, duree: 0.12, attaque: 0.015 });
}

function sonContinu(actif) {
  const t = ctx.currentTime;
  if (actif && !obstacle.continu) {
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
    o1.frequency.value = FREQ_BIP * 0.9;
    o2.frequency.value = FREQ_BIP * 1.8;
    const g2 = ctx.createGain();
    g2.gain.value = 0.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.setTargetAtTime(0.4, t, 0.06);
    o1.connect(gain);
    o2.connect(g2).connect(gain);
    gain.connect(obstacle.panner);
    o1.start();
    o2.start();
    obstacle.continu = { o1, o2, gain };
  } else if (!actif && obstacle.continu) {
    const { o1, o2, gain } = obstacle.continu;
    gain.gain.setTargetAtTime(0.0001, t, 0.05);
    o1.stop(t + 0.3);
    o2.stop(t + 0.3);
    o1.onended = () => gain.disconnect();
    obstacle.continu = null;
  }
}

/**
 * À chaque image. actif = faut-il biper ? azimut (radians, > 0 à droite), distance (m).
 * Intervalle entre deux bips : 1 s à 3 m, ~0,16 s à 1 m (échelle géométrique : l'oreille
 * perçoit les rapports de durées, pas les différences).
 */
export function majObstacle(actif, azimut = 0, distance = 3) {
  if (!ctx) return;
  if (!actif) {
    obstacle.actif = false;
    sonContinu(false);
    return;
  }
  orienter(obstacle.panner, azimut);
  if (distance < DISTANCE_CONTINU) {
    sonContinu(true);
    obstacle.actif = false;
    return;
  }
  sonContinu(false);
  const t = ctx.currentTime;
  if (!obstacle.actif) {
    obstacle.actif = true;
    obstacle.prochain = t;
  }
  if (t < obstacle.prochain - 0.02) return;
  const quand = Math.max(t, obstacle.prochain);
  bip(quand);
  const r = Math.min(1, Math.max(0, (distance - DISTANCE_CONTINU) / (3 - DISTANCE_CONTINU)));
  obstacle.prochain = quand + 0.12 * (1 / 0.12) ** r; // 0,12 s (tout près) → 1 s (à 3 m)
}

/* ---------- Sons d'interface ---------- */

/** On passe à une autre option du menu : petit « toc » discret, à gauche ou à droite selon le sens. */
export function changementOption(sens) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const sortie = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (sortie) {
    sortie.pan.value = sens * 0.6;
    sortie.connect(busInterface);
    setTimeout(() => sortie.disconnect(), 400);
  }
  note(sortie ?? busInterface, t, 660, { type: 'triangle', volume: 0.2, duree: 0.07 });
}

/** Validé : deux notes qui montent. */
export function validation() {
  if (!ctx) return;
  const t = ctx.currentTime;
  note(busInterface, t, 523, { type: 'triangle', volume: 0.25, duree: 0.12 });
  note(busInterface, t + 0.09, 784, { type: 'triangle', volume: 0.25, duree: 0.18 });
}

/** La caméra se retourne : un souffle qui glisse. */
export function bascule() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = bruit;
  const filtre = ctx.createBiquadFilter();
  filtre.type = 'bandpass';
  filtre.Q.value = 3;
  filtre.frequency.setValueAtTime(400, t);
  filtre.frequency.exponentialRampToValueAtTime(2500, t + 0.35);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.4, t + 0.05);
  env.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
  src.connect(filtre).connect(env).connect(busInterface);
  src.start(t, 0, 0.45);
  src.onended = () => env.disconnect();
}

/** La main entre dans le champ (notes qui montent) ou en sort (qui descendent). */
export function mainVue(vue) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const [a, b] = vue ? [440, 587] : [587, 392];
  note(busInterface, t, a, { volume: 0.12, duree: 0.1 });
  note(busInterface, t + 0.08, b, { volume: 0.12, duree: 0.14 });
}

/** Quelque chose n'a pas marché : deux notes graves. */
export function erreur() {
  if (!ctx) return;
  const t = ctx.currentTime;
  note(busInterface, t, 311, { type: 'triangle', volume: 0.25, duree: 0.15 });
  note(busInterface, t + 0.15, 233, { type: 'triangle', volume: 0.25, duree: 0.25 });
}

/** Pendant un calcul long (lecture de texte) : un tic-tac léger, pour savoir que ça travaille. */
export function attente(active) {
  clearInterval(minuteurAttente);
  minuteurAttente = null;
  if (!active || !ctx) return;
  minuteurAttente = setInterval(() => note(busInterface, ctx.currentTime, 880, { volume: 0.06, duree: 0.05 }), 700);
}
