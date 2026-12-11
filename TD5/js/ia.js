/**
 * ia.js — reconnaissance des monuments avec ml5.js + un modèle Teachable Machine.
 *
 * Principe :
 *   1. Teachable Machine (site de Google, sans code) entraîne un petit réseau
 *      de neurones sur NOS photos. C'est du "transfer learning" : on part de
 *      MobileNet, déjà entraîné sur des millions d'images, et on ne réentraîne
 *      que la dernière couche pour qu'elle distingue nos classes.
 *   2. On exporte le modèle (model.json + weights.bin + metadata.json) dans TD5/model/.
 *   3. ml5.js le charge et le fait tourner DANS le navigateur (TensorFlow.js
 *      sur la carte graphique, via WebGL). Aucune image n'est envoyée à un serveur.
 *
 * Trois pièges de ml5 1.5.1 (vérifiés dans son code source et en test), contournés ici :
 *   - ml5.imageClassifier() ne reconnaît un modèle perso que si on lui passe une
 *     URL ABSOLUE (https://...). Avec "./model/model.json", il charge MobileNet
 *     à la place, sans erreur !
 *   - sans p5.js, ml5.imageClassifier() renvoie une promesse : il faut un await ;
 *   - ml5 étire l'image en 224×224, alors que Teachable Machine s'entraîne sur un
 *     carré découpé au centre. Une vidéo 640×480 serait donc déformée. On fait
 *     nous-mêmes la découpe carrée dans un petit canvas.
 */

import { normaliser, ID_RIEN } from './monuments.js';

const URL_ML5 = 'https://cdn.jsdelivr.net/npm/ml5@1.5.1/dist/ml5.min.js';

// import.meta.url = adresse de CE fichier → on en déduit l'URL absolue du modèle
const URL_MODELE = new URL('../model/model.json', import.meta.url).href;

/** Taille d'entrée de MobileNet, donc de Teachable Machine. */
const TAILLE = 224;

/**
 * 5 analyses par seconde suffisent pour une scène quasi immobile.
 * Analyser les 30 ou 60 images/s de la caméra ferait chauffer le téléphone
 * pour un résultat identique.
 */
const INTERVALLE_MS = 200;

/** Un monument est validé s'il sort NB_CONFIRMATIONS fois d'affilée avec une confiance ≥ SEUIL. */
const SEUIL_CONFIANCE = 0.85;
const NB_CONFIRMATIONS = 5; // 5 × 200 ms ≈ 1 seconde stable

/**
 * Les images prises avec la webcam dans Teachable Machine sont retournées
 * (effet miroir). On retourne donc aussi l'image analysée pour être dans les
 * mêmes conditions. Si tu entraînes avec des fichiers importés (Upload),
 * mets false.
 */
const MIROIR = true;

let classifieur = null;
let promesseChargement = null;
let minuteur = null;
let session = 0; // incrémenté à chaque arrêt : invalide les analyses en cours

// Canvas hors écran, réutilisé à chaque analyse (pas de nouvel objet par image)
const canvas = document.createElement('canvas');
canvas.width = canvas.height = TAILLE;
const ctx = canvas.getContext('2d');

/* =========================================================================
 * CHARGEMENT
 * ========================================================================= */

/**
 * Lance le chargement de ml5 et du modèle, une seule fois.
 * Appelé dès l'ouverture de la page : quand l'utilisateur clique sur
 * "Démarrer", tout est souvent déjà prêt.
 * @returns {Promise<boolean>} true si le modèle est utilisable
 */
export function prechargerModele() {
  promesseChargement ??= charger();
  return promesseChargement;
}

async function charger() {
  try {
    // 1. Le modèle existe-t-il ? (sinon : mode test uniquement, inutile de télécharger ml5)
    const reponse = await fetch(URL_MODELE);
    if (!reponse.ok) {
      console.warn(`Pas de modèle dans model/ (HTTP ${reponse.status}) : seul le mode test est disponible.`);
      return false;
    }
    // 2. ml5 (contient TensorFlow.js)
    await chargerScript(URL_ML5);
    // 3. Le modèle Teachable Machine (lit aussi metadata.json pour les noms des classes).
    // Sans p5.js, ml5 1.x renvoie une PROMESSE (et non le classifieur) : d'où le await.
    classifieur = await ml5.imageClassifier(URL_MODELE);
    // ml5 ne lève pas d'erreur si le chargement échoue : il range l'erreur dans .model
    if (!classifieur.model || classifieur.model instanceof Error) throw classifieur.model;
    return true;
  } catch (erreur) {
    console.error("Impossible de charger l'IA :", erreur);
    return false;
  }
}

/** Ajoute une balise <script> classique et attend qu'elle soit exécutée. */
function chargerScript(url) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Échec du chargement de ${url}`));
    document.head.append(script);
  });
}

/* =========================================================================
 * RECONNAISSANCE
 * ========================================================================= */

/**
 * Analyse la vidéo en continu.
 * @param {HTMLVideoElement} video
 * @param {object} rappels
 * @param {(label:string, confiance:number) => void} rappels.surResultat appelé à chaque analyse
 * @param {(label:string) => void} rappels.surReconnu appelé UNE fois quand un monument est validé
 */
export function demarrerReconnaissance(video, { surResultat, surReconnu }) {
  arreterReconnaissance();
  const maSession = session;
  const historique = [];
  let analyseEnCours = false;

  minuteur = setInterval(async () => {
    // Une seule analyse à la fois : si le téléphone est lent, on saute un tour
    // au lieu d'empiler les analyses en retard.
    if (analyseEnCours || video.readyState < 2) return;
    analyseEnCours = true;

    let resultats;
    try {
      preparerImage(video);
      resultats = await classifieur.classify(canvas); // triés du plus probable au moins probable
    } catch (erreur) {
      console.warn('Analyse ratée, on réessaie au tour suivant :', erreur);
      return;
    } finally {
      analyseEnCours = false;
    }
    if (maSession !== session) return; // arrêté pendant l'analyse

    const { label, confidence } = resultats[0];
    surResultat(String(label), confidence);

    // Historique des derniers résultats "sûrs" (null = pas sûr ou "Rien")
    const sur = confidence >= SEUIL_CONFIANCE && normaliser(label) !== ID_RIEN;
    historique.push(sur ? String(label) : null);
    if (historique.length > NB_CONFIRMATIONS) historique.shift();

    const stable = historique.length === NB_CONFIRMATIONS
                && historique.every(l => l !== null && l === historique[0]);
    if (stable) {
      arreterReconnaissance();
      surReconnu(historique[0]);
    }
  }, INTERVALLE_MS);
}

export function arreterReconnaissance() {
  clearInterval(minuteur);
  minuteur = null;
  session++;
}

/**
 * Copie le carré central de la vidéo dans le canvas 224×224.
 * C'est exactement ce que fait Teachable Machine pendant l'entraînement.
 */
function preparerImage(video) {
  const l = video.videoWidth, h = video.videoHeight;
  const cote = Math.min(l, h);
  ctx.save();
  if (MIROIR) {
    ctx.translate(TAILLE, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, (l - cote) / 2, (h - cote) / 2, cote, cote, 0, 0, TAILLE, TAILLE);
  ctx.restore();
}

/** Seuil exposé pour l'affichage (la jauge passe au vert au-dessus). */
export const SEUIL = SEUIL_CONFIANCE;
