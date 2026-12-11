/**
 * main.js — le chef d'orchestre.
 *
 * Il ne fait aucun calcul lui-même : il relie les modules entre eux.
 *   capteurs.js → position et cap          ia.js     → monument reconnu
 *   wiki.js     → fiche du monument         geo.js    → distance et direction
 *   globe.js / carte.js / boussole.js → les 3 vues du résultat
 *
 * Toute l'information partagée est dans l'objet `etat`.
 */
import { MONUMENTS, trouverMonument } from './monuments.js';
import * as capteurs from './capteurs.js';
import * as ia from './ia.js';
import { chargerFiche } from './wiki.js';
import { distanceKm, capVers, formaterDistance, pointCardinal } from './geo.js';
import * as globe from './globe.js';
import * as carte from './carte.js';
import * as boussole from './boussole.js';

const etat = {
  ecran: 'accueil',                         // 'accueil' | 'scan' | 'resultat'
  position: capteurs.POSITION_PAR_DEFAUT,   // remplacée dès que le GPS répond
  positionDessinee: null,                   // position utilisée pour le dernier dessin des vues
  monument: null,                           // monument reconnu (élément de MONUMENTS)
  vue: 'globe',                             // onglet actif
  iaDisponible: false
};

// Raccourci pour récupérer un élément par son id
const $ = id => document.getElementById(id);
const video = $('video');

/* =========================================================================
 * DÉMARRAGE
 * ========================================================================= */

// L'IA commence à se charger tout de suite, pendant que l'utilisateur lit l'accueil.
ia.prechargerModele().then(ok => {
  etat.iaDisponible = ok;
  $('etat-ia').textContent = ok
    ? 'IA prête ✔'
    : 'Modèle IA absent ou injoignable : le mode test reste disponible.';
});

// Liste du mode test (utile sur PC, sans modèle, ou si l'IA hésite pendant une démo)
for (const m of MONUMENTS) $('choix-simule').add(new Option(m.nom, m.id));
$('choix-simule').addEventListener('change', e => {
  if (e.target.value) monumentReconnu(e.target.value);
  e.target.value = '';
});

$('btn-demarrer').addEventListener('click', async () => {
  // 1er await du clic : obligatoire pour l'autorisation de la boussole sur iPhone.
  // On écoute l'orientation même en cas de refus : sans autorisation, aucun
  // événement n'arrive, et la boussole affiche simplement "aucune boussole détectée".
  await capteurs.demanderPermissionOrientation();
  capteurs.suivreCap(cap => boussole.majCap(cap));
  capteurs.suivrePosition(surNouvellePosition);
  afficherEcran('scan');
  lancerScan();
});

$('btn-rescanner').addEventListener('click', () => {
  window.speechSynthesis?.cancel();
  afficherEcran('scan');
  lancerScan();
});

$('btn-ecouter').addEventListener('click', () => {
  // Synthèse vocale intégrée au navigateur : aucune librairie à charger
  if (!window.speechSynthesis) return;
  if (speechSynthesis.speaking) return speechSynthesis.cancel();
  const phrase = new SpeechSynthesisUtterance(`${$('fiche-nom').textContent}. ${$('fiche-distance').textContent}. ${$('fiche-resume').textContent}`);
  phrase.lang = 'fr-FR';
  speechSynthesis.speak(phrase);
});

document.querySelectorAll('.onglets button').forEach(bouton =>
  bouton.addEventListener('click', () => afficherVue(bouton.dataset.vue))
);

// Économie de batterie : l'app passe en arrière-plan → on coupe caméra et IA.
document.addEventListener('visibilitychange', () => {
  if (etat.ecran !== 'scan') return;
  if (document.hidden) arreterScan();
  else lancerScan();
});

/* =========================================================================
 * ÉCRANS
 * ========================================================================= */

function afficherEcran(nom) {
  etat.ecran = nom;
  document.querySelectorAll('.ecran').forEach(e => e.classList.toggle('actif', e.id === `ecran-${nom}`));
  if (nom !== 'scan') arreterScan();
}

async function lancerScan() {
  $('label-ia').textContent = 'Centre le monument dans le cadre';
  majJauge(0);
  try {
    await capteurs.demarrerCamera(video);
  } catch (erreur) {
    console.warn('Caméra indisponible :', erreur);
    $('label-ia').textContent = 'Caméra refusée ou absente : utilise le mode test.';
    return;
  }

  $('label-ia').textContent = 'Chargement de l\'IA…';
  etat.iaDisponible = await ia.prechargerModele();
  if (etat.ecran !== 'scan') return; // l'utilisateur a changé d'écran pendant l'attente
  if (!etat.iaDisponible) {
    $('label-ia').textContent = 'Pas de modèle IA : utilise le mode test.';
    return;
  }

  $('label-ia').textContent = 'Centre le monument dans le cadre';
  ia.demarrerReconnaissance(video, {
    surResultat: (label, confiance) => {
      const m = trouverMonument(label);
      $('label-ia').textContent = m
        ? `${m.nom} ? ${Math.round(confiance * 100)} %`
        : 'Je cherche…';
      majJauge(m ? confiance : 0);
    },
    surReconnu: monumentReconnu
  });
}

function arreterScan() {
  ia.arreterReconnaissance();
  capteurs.arreterCamera(video); // le voyant de la caméra s'éteint
}

function majJauge(confiance) {
  $('jauge-remplie').style.width = `${Math.round(confiance * 100)}%`;
  $('jauge-remplie').classList.toggle('sure', confiance >= ia.SEUIL);
}

/* =========================================================================
 * RÉSULTAT
 * ========================================================================= */

async function monumentReconnu(label) {
  const monument = trouverMonument(label);
  if (!monument) {
    console.warn(`Classe "${label}" inconnue dans monuments.js : vérifie les noms des classes Teachable Machine.`);
    return;
  }
  etat.monument = monument;
  if (navigator.vibrate) navigator.vibrate(100); // petit retour tactile sur Android
  afficherEcran('resultat');

  // Infos locales, affichées immédiatement
  $('fiche-nom').textContent = monument.nom;
  $('fiche-drapeau').src = `https://flagcdn.com/w80/${monument.pays}.png`;
  $('fiche-drapeau').alt = `Drapeau (${monument.pays.toUpperCase()})`;
  $('fiche-resume').textContent = monument.description;
  $('fiche-photo').removeAttribute('src');
  $('fiche-lien').href = `https://fr.wikipedia.org/wiki/${encodeURIComponent(monument.wiki.replaceAll(' ', '_'))}`;
  majDistance();
  afficherVue(etat.vue);

  // Infos Wikipédia, quand elles arrivent
  const fiche = await chargerFiche(monument);
  if (etat.monument !== monument) return; // un autre monument a été scanné entre-temps
  // textContent (jamais innerHTML) pour du texte venant d'Internet : aucun code ne peut s'injecter
  $('fiche-resume').textContent = fiche.resume;
  $('fiche-lien').href = fiche.lien;
  if (fiche.image) {
    $('fiche-photo').src = fiche.image;
    $('fiche-photo').alt = fiche.titre;
  }
}

function majDistance() {
  const { position, monument } = etat;
  if (!monument) return;
  const km = distanceKm(position, monument);
  const cap = capVers(position, monument);
  $('fiche-distance').textContent = `À ${formaterDistance(km)} de toi, direction ${Math.round(cap)}° (${pointCardinal(cap)})`;
  $('fiche-position').textContent = position.parDefaut
    ? 'Position par défaut : Nice (GPS refusé ou pas encore disponible)'
    : `Ta position : précision ±${formaterDistance(position.precision / 1000)}`;
}

/* =========================================================================
 * VUES (onglets)
 * ========================================================================= */

function afficherVue(nom) {
  etat.vue = nom;
  document.querySelectorAll('.onglets button').forEach(b => b.classList.toggle('actif', b.dataset.vue === nom));
  document.querySelectorAll('.vue').forEach(v => v.classList.toggle('actif', v.id === `vue-${nom}`));

  boussole.arreter(); // seule la boussole a des mises à jour en continu
  const { position, monument } = etat;
  if (nom === 'globe') globe.afficher($('vue-globe'), position, monument);
  if (nom === 'carte') carte.afficher($('vue-carte'), position, monument);
  if (nom === 'boussole') boussole.afficher($('vue-boussole'), position, monument);
  etat.positionDessinee = position;
}

/**
 * Le GPS envoie des positions régulièrement, souvent à quelques mètres près.
 * Redessiner une vue à chaque fois serait inutile : on ne le fait que si
 * l'utilisateur a bougé de plus d'1 km (ou si c'est la 1re vraie position).
 */
function surNouvellePosition(position) {
  const avant = etat.position;
  etat.position = position;
  if (etat.ecran !== 'resultat') return;
  majDistance();
  const premiereVraiePosition = avant.parDefaut && !position.parDefaut;
  if (premiereVraiePosition || distanceKm(etat.positionDessinee ?? avant, position) > 1) {
    afficherVue(etat.vue);
  }
}
