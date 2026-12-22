/**
 * voix.js — la voix du guide (synthèse vocale du navigateur, sans réseau ni fichier).
 *
 * Trois règles pour qu'une voix reste utile en mouvement :
 *   - pas d'arriéré : si un message arrive pendant qu'on parle, il REMPLACE celui qui
 *     attendait. Entendre « tourne à gauche » trois secondes trop tard est pire que rien ;
 *   - les messages urgents (choc, arrivée, réponse à un geste) coupent la parole ;
 *   - les messages « en file » (l'IA est prête…) attendent leur tour sans être remplacés.
 * Chaque message est aussi écrit dans une zone aria-live : un lecteur d'écran
 * (NVDA, VoiceOver, TalkBack) le lit si l'utilisateur préfère sa propre voix.
 */

const synthese = window.speechSynthesis ?? null;

let zone = null;
let actif = true;
let vitesse = 1.1;
let voixFr = null;
let enCours = null;
let enAttente = null;
const file = [];
let surParole = () => {};
let garde = null;
let dernier = '';

function choisirVoix() {
  const voix = synthese?.getVoices() ?? [];
  const fr = voix.filter((v) => v.lang?.toLowerCase().startsWith('fr'));
  // Une voix locale répond tout de suite ; une voix « en ligne » (Google) a de la latence.
  voixFr = fr.find((v) => v.localService) ?? fr[0] ?? null;
}

/** zoneTexte : élément aria-live où le texte est recopié. parole(true/false) : début / fin de parole. */
export function initVoix(zoneTexte, parole) {
  zone = zoneTexte;
  surParole = parole;
  if (!synthese) return;
  choisirVoix();
  synthese.addEventListener?.('voiceschanged', choisirVoix);
}

/**
 * À appeler DANS un clic : iOS ne laisse parler une page qu'après un premier
 * énoncé déclenché par l'utilisateur. Un énoncé vide suffit.
 */
export function debloquerVoix() {
  if (!synthese) return;
  const u = new SpeechSynthesisUtterance('');
  synthese.speak(u);
}

export function voixDisponible() {
  return Boolean(synthese);
}

export function reglerVoix({ active, debit }) {
  if (active !== undefined) {
    actif = active;
    if (!actif) taire();
  }
  if (debit !== undefined) vitesse = debit;
}

export function taire() {
  enAttente = null;
  file.length = 0;
  enCours = null;
  clearTimeout(garde);
  synthese?.cancel();
  surParole(false);
}

/** Le dernier message, pour « répéter ». */
export function dernierMessage() {
  return dernier;
}

/**
 * Le texte s'affiche (et part au lecteur d'écran) au moment où la voix le DIT, pas quand il
 * entre en attente : sinon l'écran montrerait déjà la consigne suivante pendant qu'on entend
 * encore la précédente. C'est aussi ce texte-là que « répéter » redit.
 */
function afficher(texte) {
  dernier = texte;
  // textContent, jamais innerHTML : même nos propres textes ne sont pas du HTML.
  if (zone) zone.textContent = texte;
}

export function dire(texte, { urgent = false, enFile = false } = {}) {
  if (!texte) return;
  if (!actif || !synthese) {
    afficher(texte);
    return;
  }
  if (urgent) {
    taire();
    parler(texte);
  } else if (enCours) {
    if (enFile) file.push(texte);
    else enAttente = texte;
  } else {
    parler(texte);
  }
}

function parler(texte) {
  afficher(texte);
  const u = new SpeechSynthesisUtterance(texte);
  u.lang = 'fr-FR';
  if (voixFr) u.voice = voixFr;
  u.rate = vitesse;
  const fin = () => {
    // Après un cancel(), l'ancien énoncé finit en retard : il ne doit pas toucher au nouveau.
    if (enCours !== u) return;
    clearTimeout(garde);
    enCours = null;
    surParole(false);
    if (file.length) {
      parler(file.shift());
    } else if (enAttente) {
      const suivant = enAttente;
      enAttente = null;
      parler(suivant);
    }
  };
  u.onstart = () => surParole(true);
  u.onend = fin;
  u.onerror = fin;
  enCours = u;
  // Certains navigateurs oublient parfois d'envoyer « end » : sans garde-fou, plus rien ne serait dit.
  clearTimeout(garde);
  garde = setTimeout(fin, 2000 + (texte.length * 90) / vitesse);
  synthese.speak(u);
}
