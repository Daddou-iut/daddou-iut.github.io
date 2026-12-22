/**
 * ia.js — les deux réseaux de neurones de MediaPipe (Google), déjà entraînés :
 *   - Gesture Recognizer : les 21 points de la main + le geste (Thumb_Up, Victory…) ;
 *   - Object Detector (EfficientDet-Lite0) : les objets de l'image parmi 80 sortes
 *     (personne, chaise, vélo…) avec leur rectangle.
 *
 * Tout tourne dans le navigateur (WebAssembly + carte graphique) : les images de la
 * caméra ne quittent jamais l'appareil. Seuls le code et les modèles (~16 Mo) sont téléchargés.
 *
 * Une analyse BLOQUE la page pendant qu'elle tourne. On n'en lance donc qu'une par image
 * (main OU objets, celle qui attend depuis le plus longtemps), et on espace les analyses
 * si la machine est lente : le son et l'affichage doivent rester fluides.
 */

// Version FIGÉE (jamais « @latest ») : l'API vérifiée est celle de cette version (vision.d.ts).
const VERSION = '1.3.0';
const BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODELES = {
  main: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
  objets: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite',
};

/** Points de la paume (poignet + bases des doigts) : leur moyenne bouge peu quand les doigts changent. */
const PAUME = [0, 5, 9, 13, 17];

/** Intervalle minimal entre deux analyses : 15 par seconde pour la main, 7 pour les objets. */
const taches = {
  main: { modele: null, min: 66, intervalle: 66, prochaine: 0, tempsVideo: -1, echecs: 0, panne: false, derniere: 0, ecart: 66 },
  objets: { modele: null, min: 140, intervalle: 140, prochaine: 0, tempsVideo: -1, echecs: 0, panne: false },
};

let mediapipe = null;
let fichiers = null;

async function preparer() {
  mediapipe ??= await import(`${BASE}/vision_bundle.mjs`);
  fichiers ??= await mediapipe.FilesetResolver.forVisionTasks(`${BASE}/wasm`);
}

/** Carte graphique d'abord ; sans WebGL utilisable (vieux PC), le processeur, plus lent mais sûr. */
async function creer(Tache, options) {
  try {
    return await Tache.createFromOptions(fichiers, { ...options, baseOptions: { ...options.baseOptions, delegate: 'GPU' } });
  } catch (erreur) {
    console.warn('MediaPipe : GPU indisponible, passage au CPU', erreur);
    return Tache.createFromOptions(fichiers, { ...options, baseOptions: { ...options.baseOptions, delegate: 'CPU' } });
  }
}

export async function chargerGestes() {
  await preparer();
  taches.main.modele = await creer(mediapipe.GestureRecognizer, {
    baseOptions: { modelAssetPath: MODELES.main },
    runningMode: 'VIDEO',
    numHands: 1,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  });
}

export async function chargerObjets() {
  await preparer();
  taches.objets.modele = await creer(mediapipe.ObjectDetector, {
    baseOptions: { modelAssetPath: MODELES.objets },
    runningMode: 'VIDEO',
    scoreThreshold: 0.35,
    maxResults: 10,
  });
}

export function pret(nom) {
  return Boolean(taches[nom].modele) && !taches[nom].panne;
}

/** Le modèle s'est chargé mais chaque analyse échoue (ex. : navigateur sans WebGL). */
export function enPanne(nom) {
  return taches[nom].panne;
}

/**
 * Temps RÉEL entre deux analyses de la main (ms) : sert à régler la tolérance « main perdue ».
 * Avec la caméra arrière, une détection d'objets s'intercale entre deux analyses de la main :
 * l'écart réel est bien plus grand que l'intervalle prévu. On garde le pire écart récent
 * (il redescend doucement), sinon un geste tenu (✌️, 👍) serait « perdu » entre deux analyses.
 */
export function ecartMain() {
  return taches.main.ecart;
}

/** Temps entre deux analyses d'objets (ms) : sert à régler la persistance d'un obstacle. */
export function intervalleObjets() {
  return taches.objets.intervalle;
}

/**
 * Lance au plus UNE analyse sur l'image courante.
 * objets : faut-il aussi chercher les objets (caméra arrière) ?
 * Renvoie null, { type: 'main', main } ou { type: 'objets', detections, largeur, hauteur }.
 */
export function analyser(video, t, { objets = false } = {}) {
  if (!video || video.readyState < 2) return null;
  const candidates = [];
  if (pret('main')) candidates.push('main');
  if (objets && pret('objets')) candidates.push('objets');
  const dues = candidates.filter((nom) => t >= taches[nom].prochaine && video.currentTime !== taches[nom].tempsVideo);
  if (!dues.length) return null;
  const nom = dues.sort((a, b) => taches[a].prochaine - taches[b].prochaine)[0];
  const tache = taches[nom];
  tache.tempsVideo = video.currentTime;
  if (nom === 'main') {
    tache.ecart = Math.max(tache.min, Math.min(3000, t - tache.derniere), tache.ecart * 0.9);
    tache.derniere = t;
  }
  const debut = performance.now();
  let resultat;
  try {
    resultat = nom === 'main' ? tache.modele.recognizeForVideo(video, t) : tache.modele.detectForVideo(video, t);
  } catch (erreur) {
    console.warn(`MediaPipe (${nom}) : analyse impossible`, erreur);
    tache.prochaine = t + 500;
    // Une erreur isolée arrive (changement de caméra…). Dix de suite : ça ne marchera pas ici
    // (MediaPipe a besoin de WebGL même sans carte graphique). On arrête et on le DIT.
    if (++tache.echecs < 10) return null;
    tache.panne = true;
    return { type: 'panne', nom };
  }
  tache.echecs = 0;
  // Machine lente : on espace pour laisser au moins un tiers du temps au son et au dessin.
  tache.intervalle = Math.max(tache.min, (performance.now() - debut) * 1.5);
  tache.prochaine = t + tache.intervalle;

  if (nom === 'objets') {
    return { type: 'objets', detections: resultat.detections ?? [], largeur: video.videoWidth, hauteur: video.videoHeight };
  }
  const points = resultat.landmarks?.[0];
  if (!points) return { type: 'main', main: { presente: false } };
  let x = 0, y = 0;
  for (const i of PAUME) { x += points[i].x; y += points[i].y; }
  const meilleur = resultat.gestures?.[0]?.[0];
  return {
    type: 'main',
    main: {
      presente: true,
      geste: meilleur?.categoryName || 'None',
      score: meilleur?.score ?? 0,
      // Coordonnées BRUTES de l'image (0 à 1) : c'est gestes.js qui sait s'il faut retourner.
      x: x / PAUME.length,
      y: y / PAUME.length,
      points,
    },
  };
}
