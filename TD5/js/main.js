/**
 * main.js — chef d'orchestre d'Écho : état, menu vocal, actions, bascule de caméra, boucle.
 * C'est le SEUL module qui relie les autres.
 *
 * Deux façons d'utiliser la caméra :
 *   - caméra AVANT (celle de l'écran) : elle voit la main → on choisit dans le menu ;
 *   - caméra ARRIÈRE : elle regarde devant → description, couleur, texte, et bips d'obstacle.
 * Sur un PC à une seule webcam, la même caméra fait les deux.
 *
 * Boucle (requestAnimationFrame) : une analyse IA au plus par image (main ou objets),
 * commandes, bips d'obstacle, dessin, et textes de l'écran 4 fois par seconde.
 */

import {
  initSons, suspendreSons, reprendreSons, baisserPendantVoix, majObstacle,
  changementOption, validation, bascule as sonBascule, mainVue, erreur, attente,
} from './sons.js';
import { initVoix, debloquerVoix, dire, taire, reglerVoix, dernierMessage, voixDisponible } from './voix.js';
import { ouvrirCamera, arreterCamera, uneSeuleCamera, capturer } from './camera.js';
import { chargerGestes, chargerObjets, pret, enPanne, analyser, ecartMain, intervalleObjets } from './ia.js';
import { creerGestes, oublierMain, observerMain, lireGestes, etatTexte } from './gestes.js';
import { lireScene, obstaclePrincipal, creerSuivi, suivre, obstacleActuel, decrireScene, alerte, distanceTexte } from './scene.js';
import { couleurDominante } from './couleur.js';
import { lecturePrete, lireTexte } from './lecture.js';
import { initVue, dessiner } from './vue.js';

const $ = (id) => document.getElementById(id);
const parametres = new URLSearchParams(location.search);
const DEBUG = parametres.has('debug');

/** Une alerte vocale d'obstacle quand il est à moins de 1,2 m (les bips, eux, commencent à 3 m). */
const DISTANCE_ALERTE = 1.2;

const AIDE = "Aide. Avec la caméra de l'écran, balaie la main vers la droite pour l'option suivante, "
  + 'vers la gauche pour la précédente. Pouce levé : valider. Poing fermé : je me tais. Index levé : je répète. '
  + 'Signe V : je retourne la caméra. '
  + 'Avec la caméra arrière, je regarde devant toi. Des bips graves te préviennent des obstacles : '
  + "plus ils sont rapprochés, plus l'obstacle est près, et ils viennent de son côté. Un son continu veut dire : stop. "
  + "Pour revenir à la caméra de l'écran, fais V devant la caméra arrière, ou tape deux fois sur l'écran. "
  + 'Au clavier : flèches pour choisir, Entrée pour valider, C pour la caméra, S pour stop, R pour répéter.';

const etat = {
  ecran: 'accueil',
  camera: 'avant',
  miroir: true,
  cameraOk: false,
  basculeEnCours: false,
  menu: 0,
  bips: true,
  occupe: false,
  /** Augmenté par « stop » : une action en cours (lecture…) qui voit le jeton changer se tait. */
  jeton: 0,
  gestes: creerGestes(),
  suivi: creerSuivi(),
  objets: [],
  collecte: null,
  main: null,
  /** Modèles qui n'ont pas pu se télécharger : 'main', 'objets'. */
  iaManquante: new Set(),
  mainJamaisVue: true,
  alertes: new Map(),
  derniereAlerte: -Infinity,
  boucleLancee: false,
  prochainTableau: 0,
};

/** Le menu vocal. camera : l'option a besoin de regarder devant (caméra arrière). */
const MENU = [
  { id: 'devant', titre: "Qu'est-ce qu'il y a devant moi ?", camera: true },
  { id: 'couleur', titre: 'De quelle couleur est-ce ?', camera: true },
  { id: 'texte', titre: 'Lis-moi le texte', camera: true },
  { id: 'heure', titre: 'Quelle heure est-il ?' },
  { id: 'bips', titre: () => `Bips d'obstacle : ${etat.bips ? 'activés' : 'désactivés'}` },
];
const titre = (option) => (typeof option.titre === 'function' ? option.titre() : option.titre);
const annonceOption = () => `${titre(MENU[etat.menu])} ${etat.menu + 1} sur ${MENU.length}.`;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** La caméra regarde-t-elle devant l'utilisateur ? */
const regardeDevant = () => etat.cameraOk && (etat.camera === 'arriere' || uneSeuleCamera());

/* ---------- Réglages (gardés dans le navigateur ; tout marche aussi sans) ---------- */

const CLE_REGLAGES = 'echo-reglages';
const reglages = { voix: true, debit: 1.1 };
try {
  Object.assign(reglages, JSON.parse(localStorage.getItem(CLE_REGLAGES)) ?? {});
} catch { /* navigation privée, stockage bloqué : réglages par défaut */ }

function sauverReglages() {
  try { localStorage.setItem(CLE_REGLAGES, JSON.stringify(reglages)); } catch { /* idem */ }
}

/* ---------- Démarrage ---------- */

function afficherEcran(nom) {
  etat.ecran = nom;
  for (const e of document.querySelectorAll('.ecran')) e.classList.toggle('actif', e.id === `ecran-${nom}`);
}

async function commencer() {
  // Dans le clic, AVANT tout await : c'est le seul moment où le son et la voix peuvent être débloqués.
  const sonOk = initSons();
  debloquerVoix();
  afficherEcran('principal');
  $('ecran-principal').focus();
  dire("Bienvenue dans Écho. Je t'écoute avec la caméra de l'écran. "
    + 'Balaie la main vers la droite ou vers la gauche pour choisir, pouce levé pour valider. '
    + "Pour l'aide, fais le signe je t'aime, ou appuie sur H.", { urgent: true });
  dire(annonceOption(), { enFile: true });
  if (!sonOk) dire('Ce navigateur ne sait pas produire de son : pas de bips d\'obstacle.', { enFile: true });
  if (!voixDisponible()) $('message').textContent = "Pas de synthèse vocale dans ce navigateur : les messages s'affichent ici.";
  if (!etat.boucleLancee) {
    etat.boucleLancee = true;
    requestAnimationFrame(boucle);
  }
  if (await ouvrir('avant')) {
    if (uneSeuleCamera()) dire("Cet appareil n'a qu'une caméra : je m'en sers pour tes gestes et pour regarder.", { enFile: true });
  } else {
    erreur();
    majEtatIA('Pas de caméra : utilise le clavier ou les boutons.');
    dire("Je n'ai pas accès à la caméra. Utilise les boutons en bas de l'écran, ou le clavier : flèches et Entrée.", { enFile: true });
    return;
  }
  if (!(DEBUG && parametres.has('sans-ia'))) chargerIA();
}

/** Gestes d'abord (indispensables tout de suite), objets ensuite (pour la caméra arrière). */
/** Le modèle est chargé, mais chaque analyse échoue : on le dit, sinon on attendrait pour rien. */
function signalerPanne(nom) {
  erreur();
  if (nom === 'main') {
    majEtatIA('IA des gestes en panne sur ce navigateur.');
    dire("Je n'arrive pas à voir ta main avec ce navigateur. Utilise les boutons ou le clavier. Essaie aussi Chrome ou Safari à jour.", { urgent: true });
  } else {
    majEtatIA("Détection d'objets en panne sur ce navigateur.");
    dire("Je n'arrive pas à reconnaître les objets avec ce navigateur. La couleur, le texte et l'heure marchent encore.", { enFile: true });
  }
}

async function chargerIA() {
  majEtatIA("Chargement de l'IA des gestes…");
  try {
    await chargerGestes();
    dire('Je vois tes gestes. Montre ta main à la caméra.', { enFile: true });
  } catch (e) {
    console.error('MediaPipe (gestes) :', e);
    etat.iaManquante.add('main');
    erreur();
    dire("La détection de la main n'a pas pu démarrer. Utilise le clavier ou les boutons.", { enFile: true });
  }
  majEtatIA('Chargement de la détection d’objets…');
  try {
    await chargerObjets();
    majEtatIA(pret('main') ? 'IA prête : gestes et objets.' : 'Détection d’objets prête (gestes indisponibles).');
  } catch (e) {
    console.error('MediaPipe (objets) :', e);
    etat.iaManquante.add('objets');
    majEtatIA('Détection d’objets indisponible (réseau ?).');
  }
}

function majEtatIA(texte) {
  $('etat-ia').textContent = texte;
}

/** Ouvre une caméra et ajuste l'affichage. Renvoie vrai si ça a marché. */
async function ouvrir(voulue) {
  try {
    const r = await ouvrirCamera($('video'), voulue);
    etat.camera = r.face;
    etat.miroir = r.miroir;
    etat.cameraOk = true;
    const v = $('video');
    // La zone d'affichage prend les proportions de la caméra : les cadres tombent pile sur l'image.
    $('scene').style.setProperty('--ratio', String((v.videoWidth || 4) / (v.videoHeight || 3)));
    v.classList.toggle('miroir', etat.miroir);
    return true;
  } catch (e) {
    console.warn('Caméra :', e);
    etat.cameraOk = false;
    return false;
  }
}

/* ---------- Bascule de caméra ---------- */

async function basculer(cible = etat.camera === 'avant' ? 'arriere' : 'avant', { annoncer = true } = {}) {
  if (etat.basculeEnCours) return false;
  if (uneSeuleCamera()) {
    dire("Il n'y a qu'une caméra sur cet appareil : je m'en sers déjà pour tout.", { urgent: true });
    return true;
  }
  etat.basculeEnCours = true;
  sonBascule();
  majObstacle(false);
  oublierMain(etat.gestes);
  etat.main = null;
  etat.objets = [];
  const precedente = etat.camera;
  let ok = await ouvrir(cible);
  if (!ok) {
    erreur();
    dire("Je n'arrive pas à ouvrir cette caméra.", { urgent: true });
    await ouvrir(precedente);
  } else if (etat.camera !== cible) {
    // Demandé l'arrière, obtenu l'avant : une seule caméra en réalité.
    ok = true;
    dire("Cet appareil n'a qu'une caméra : je m'en sers pour tout.", { urgent: true });
  } else if (annoncer) {
    dire(etat.camera === 'arriere'
      ? "Caméra arrière : je regarde devant toi. Fais V devant la caméra, ou tape deux fois sur l'écran, pour revenir."
      : "Caméra de l'écran : je t'écoute. " + annonceOption(), { urgent: true });
  }
  etat.basculeEnCours = false;
  return ok;
}

/* ---------- Menu et actions ---------- */

function changerOption(sens) {
  etat.menu = (etat.menu + sens + MENU.length) % MENU.length;
  changementOption(sens);
  dire(annonceOption(), { urgent: true });
}

async function valider() {
  if (etat.occupe) {
    dire("Attends, je n'ai pas fini. Poing fermé pour arrêter.", { urgent: true });
    return;
  }
  const option = MENU[etat.menu];
  validation();
  etat.occupe = true;
  const jeton = etat.jeton;
  try {
    if (option.camera) {
      if (!etat.cameraOk) {
        erreur();
        dire("Il me faut la caméra pour ça, et je n'y ai pas accès.", { urgent: true });
        return;
      }
      if (etat.camera === 'avant' && !uneSeuleCamera()) {
        dire('Je passe sur la caméra arrière. Tiens le téléphone devant toi.', { urgent: true });
        if (!(await basculer('arriere', { annoncer: false }))) return;
        // Le temps de viser.
        await pause(1500);
        if (jeton !== etat.jeton) return;
      }
    }
    if (option.id === 'devant') await decrireDevant(jeton);
    else if (option.id === 'couleur') direCouleur();
    else if (option.id === 'texte') await lire(jeton);
    else if (option.id === 'heure') direHeure();
    else if (option.id === 'bips') basculerBips();
  } finally {
    etat.occupe = false;
    attente(false);
  }
}

/** Regarde pendant 1,3 s (plusieurs analyses : une seule image peut se tromper), puis décrit. */
async function decrireDevant(jeton) {
  if (!pret('objets')) {
    erreur();
    dire(enPanne('objets') || etat.iaManquante.has('objets')
      ? "La détection d'objets ne marche pas ici. La couleur, le texte et l'heure marchent encore."
      : "La détection d'objets se charge encore. Réessaie dans un instant.", { urgent: true });
    return;
  }
  dire('Je regarde.', { urgent: true });
  // On regarde 1,3 s ET au moins 3 analyses : sur un appareil lent, 1,3 s ne donnerait qu'une
  // image ou deux, pas assez pour écarter les erreurs. Tic-tac si ça dure (8 s au plus).
  etat.collecte = [];
  const debut = performance.now();
  let tictac = false;
  for (;;) {
    await pause(100);
    const duree = performance.now() - debut;
    if (jeton !== etat.jeton || enPanne('objets') || duree >= 8000 || (duree >= 1300 && etat.collecte.length >= 3)) break;
    if (duree >= 2000 && !tictac) { tictac = true; attente(true); }
  }
  attente(false);
  const images = etat.collecte;
  etat.collecte = null;
  if (jeton !== etat.jeton || enPanne('objets')) return; // la panne est déjà annoncée
  // Ce qu'on vient de décrire n'a pas besoin d'une alerte juste après (« Attention, une chaise… »).
  const maintenant = performance.now();
  for (const objets of images) for (const o of objets) etat.alertes.set(o.cle, maintenant);
  dire(decrireScene(images), { urgent: true });
}

function direCouleur() {
  const toile = capturer($('video'), { carre: 0.35 });
  const pixels = toile.getContext('2d').getImageData(0, 0, toile.width, toile.height);
  const r = couleurDominante(pixels);
  if (r.rgb) $('pastille').style.background = `rgb(${r.rgb.join(',')})`;
  $('pastille').hidden = !r.rgb;
  dire(r.texte, { urgent: true });
}

async function lire(jeton) {
  // On photographie TOUT DE SUITE : même si Tesseract met du temps à se charger, l'image est la bonne.
  const toile = capturer($('video'));
  attente(true);
  dire(lecturePrete() ? 'Je lis.' : 'Je prépare la lecture. La première fois, ça prend quelques secondes.', { urgent: true });
  let texte;
  try {
    texte = await lireTexte(toile);
  } catch (e) {
    console.error('Tesseract :', e);
    attente(false);
    if (jeton === etat.jeton) {
      erreur();
      dire("La lecture n'a pas pu démarrer. Vérifie la connexion internet.", { urgent: true });
    }
    return;
  }
  attente(false);
  if (jeton !== etat.jeton) return;
  dire(texte ? `Je lis : ${texte}` : 'Je ne trouve pas de texte lisible. Approche le texte à 20 centimètres, avec de la lumière, et réessaie.', { urgent: true });
}

function direHeure() {
  const d = new Date();
  const h = d.getHours(), m = d.getMinutes();
  const heures = h === 0 ? 'minuit' : h === 12 ? 'midi' : `${h} heure${h > 1 ? 's' : ''}`;
  const jour = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  dire(`Il est ${heures}${m ? ` ${m}` : ''}. Nous sommes le ${jour}.`, { urgent: true });
}

function basculerBips() {
  etat.bips = !etat.bips;
  if (!etat.bips) majObstacle(false);
  dire(`Bips d'obstacle ${etat.bips ? 'activés' : 'désactivés'}.`, { urgent: true });
}

/** Toutes les commandes passent par ici : gestes, clavier, boutons, double-tape. */
function traiter(commande) {
  switch (commande) {
    case 'suivant': changerOption(1); break;
    case 'precedent': changerOption(-1); break;
    case 'valider': valider(); break;
    case 'camera': basculer(); break;
    case 'stop':
      etat.jeton++;
      taire();
      attente(false);
      break;
    case 'repeter': dire(dernierMessage(), { urgent: true }); break;
    case 'aide': dire(AIDE, { urgent: true }); break;
    case 'mainVue':
      mainVue(true);
      if (etat.mainJamaisVue) {
        etat.mainJamaisVue = false;
        dire('Je vois ta main. Garde-la au milieu, puis balaie vers la droite.', { enFile: true });
      }
      break;
    case 'mainPerdue': mainVue(false); break;
    default: break;
  }
}

/* ---------- Boucle ---------- */

function boucle(t) {
  requestAnimationFrame(boucle);
  if (etat.ecran !== 'principal' || document.hidden) return;
  const regarde = regardeDevant();

  if (etat.cameraOk && !etat.basculeEnCours) {
    etat.gestes.tolerance = Math.max(400, ecartMain() * 2.5);
    etat.suivi.persistance = Math.max(700, intervalleObjets() * 2 + 100);
    const r = analyser($('video'), t, { objets: regarde });
    if (r?.type === 'main') {
      etat.main = r.main;
      observerMain(etat.gestes, r.main, t, etat.miroir);
    } else if (r?.type === 'objets') {
      etat.objets = lireScene(r.detections, r.largeur, r.hauteur, { miroir: etat.miroir, uneSeule: uneSeuleCamera() });
      etat.collecte?.push(etat.objets);
      suivre(etat.suivi, obstaclePrincipal(etat.objets), t);
    } else if (r?.type === 'panne') {
      signalerPanne(r.nom);
    }
  }
  for (const commande of lireGestes(etat.gestes, t)) traiter(commande);

  const obstacle = regarde && etat.bips ? obstacleActuel(etat.suivi, t) : null;
  if (obstacle) {
    majObstacle(true, obstacle.azimut, obstacle.distance);
    alerter(obstacle, t);
  } else {
    majObstacle(false);
  }

  const option = MENU[etat.menu].id;
  dessiner({
    objets: regarde ? etat.objets : [],
    obstacle: obstacle?.objet ?? null,
    main: etat.gestes.presente ? etat.main : null,
    miroir: etat.miroir,
    bandes: !regarde || uneSeuleCamera(),
    viseur: regarde && (option === 'couleur' || option === 'texte'),
  });

  if (t >= etat.prochainTableau) {
    etat.prochainTableau = t + 250;
    majTableau(regarde, obstacle);
  }
}

/** Obstacle tout proche : on le dit (une fois par sorte d'objet toutes les 8 s) et on vibre. */
function alerter(obstacle, t) {
  // Pendant « devant moi », on ne coupe pas la réponse demandée : les bips préviennent déjà.
  if (obstacle.distance > DISTANCE_ALERTE || etat.collecte) return;
  const cle = obstacle.objet.cle;
  if (t - (etat.alertes.get(cle) ?? -Infinity) < 8000 || t - etat.derniereAlerte < 3000) return;
  etat.alertes.set(cle, t);
  etat.derniereAlerte = t;
  navigator.vibrate?.(200);
  dire(alerte(obstacle.objet, obstacle.azimut), { urgent: true });
}

/* ---------- Textes de l'écran (DOM modifié seulement quand ça change) ---------- */

const affiche = {};
function ecrire(id, texte) {
  if (affiche[id] === texte) return;
  affiche[id] = texte;
  $(id).textContent = texte;
}

function majTableau(regarde, obstacle) {
  let camera = '🤳 Caméra de l’écran : je t’écoute';
  if (!etat.cameraOk) camera = '🚫 Pas de caméra';
  else if (uneSeuleCamera()) camera = '💻 Webcam : gestes et regard';
  else if (regarde) camera = '📷 Caméra arrière : je regarde devant';
  ecrire('info-camera', camera);
  ecrire('info-option', `${etat.menu + 1}/${MENU.length} · ${titre(MENU[etat.menu])}`);
  ecrire('etat-main', pret('main') ? etatTexte(etat.gestes)
    : enPanne('main') || etat.iaManquante.has('main') ? 'Gestes indisponibles : boutons ou clavier' : 'IA des gestes pas encore prête');
  const bips = !etat.bips ? 'Bips coupés' : !regarde ? 'Bips : seulement caméra arrière'
    : obstacle ? `🔊 ${obstacle.objet.nom}, ${distanceTexte(obstacle.distance)}` : 'Aucun obstacle proche';
  ecrire('info-obstacle', bips);
}

/* ---------- Événements ---------- */

function brancher() {
  initVoix($('message'), (parle) => baisserPendantVoix(parle));
  initVue($('calque'));

  const caseVoix = $('case-voix');
  const choixDebit = $('choix-debit');
  caseVoix.checked = reglages.voix;
  choixDebit.value = String(reglages.debit);
  reglerVoix({ active: reglages.voix, debit: reglages.debit });
  caseVoix.addEventListener('change', () => {
    reglages.voix = caseVoix.checked;
    reglerVoix({ active: reglages.voix });
    sauverReglages();
  });
  choixDebit.addEventListener('change', () => {
    reglages.debit = Number(choixDebit.value);
    reglerVoix({ debit: reglages.debit });
    sauverReglages();
  });

  $('btn-commencer').addEventListener('click', commencer);
  for (const bouton of document.querySelectorAll('[data-action]')) {
    bouton.addEventListener('click', () => traiter(bouton.dataset.action));
  }

  const TOUCHES = {
    ArrowRight: 'suivant', ArrowLeft: 'precedent', Enter: 'valider', KeyC: 'camera',
    KeyS: 'stop', Escape: 'stop', KeyH: 'aide', KeyR: 'repeter',
  };
  document.addEventListener('keydown', (e) => {
    if (etat.ecran !== 'principal' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('input, select, textarea')) return;
    // Entrée sur un bouton : c'est le bouton qui doit réagir.
    if (e.code === 'Enter' && e.target.closest?.('button')) return;
    const commande = TOUCHES[e.code];
    if (commande) {
      e.preventDefault();
      traiter(commande);
    }
  });

  // Double-tape N'IMPORTE OÙ sur l'image : retourner la caméra. Pas de bouton à trouver.
  let dernierTap = { t: 0, x: 0, y: 0 };
  $('scene').addEventListener('pointerup', (e) => {
    const t = performance.now();
    if (t - dernierTap.t < 400 && Math.hypot(e.clientX - dernierTap.x, e.clientY - dernierTap.y) < 60) {
      dernierTap = { t: 0, x: 0, y: 0 };
      traiter('camera');
    } else {
      dernierTap = { t, x: e.clientX, y: e.clientY };
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (etat.ecran !== 'principal') return;
    if (document.hidden) {
      // Page cachée : on coupe tout, caméra comprise (batterie, vie privée).
      suspendreSons();
      taire();
      majObstacle(false);
      arreterCamera($('video'));
      etat.cameraOk = false;
    } else {
      reprendreSons();
      ouvrir(etat.camera);
    }
  });

  if (DEBUG) {
    // Pour les tests automatiques : injecter une main ou une commande sans caméra.
    window.echo = {
      etat, traiter,
      observer: (main) => observerMain(etat.gestes, main, performance.now(), etat.miroir),
    };
  }
}

brancher();
