/**
 * boussole.js — une rose des vents 3D et une flèche qui pointe vers le monument.
 *
 * Reprend le TD2 (deviceorientation qui fait tourner un objet 3D) et le TD4
 * (cap absolu par rapport au nord).
 *
 * Le calcul tient en une ligne :
 *     angle de la flèche = (cap vers le monument) − (cap du téléphone)
 * Exemple : le Taj Mahal est à 100° (est) ; si tu regardes vers 70°, la flèche
 * doit tourner de +30°, donc vers la droite.
 *
 * Rendu à la demande : on ne redessine que quand le cap change de plus de 0,5°.
 */
import * as THREE from 'three';
import { capVers, distanceKm, formaterDistance, pointCardinal, differenceAngle } from './geo.js';

const deg = THREE.MathUtils.degToRad;

let renderer, scene, camera;
let rose, fleche, materielFleche;
let texte;
let actif = false;
let capTelephone = null;   // null = aucun capteur détecté
let capMonument = 0;
let monumentActuel = null;
let distanceActuelle = 0;
let dernierCapDessine = null;
let rafPrevu = false;

/* =========================================================================
 * CRÉATION DE LA SCÈNE (une seule fois)
 * ========================================================================= */

function initialiser(conteneur) {
  texte = conteneur.querySelector('#boussole-texte');

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  conteneur.prepend(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x111111);

  // Caméra au-dessus et un peu en arrière : l'avant (−Z) est vers le haut de l'écran
  camera = new THREE.PerspectiveCamera(45, 1, 0.1, 50);
  camera.position.set(0, 2.8, 1.8);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.AmbientLight(0xffffff, 1.2));
  const lumiere = new THREE.DirectionalLight(0xffffff, 2);
  lumiere.position.set(2, 4, 3);
  scene.add(lumiere);

  // Rose des vents : un disque plat avec une texture dessinée dans un canvas.
  // 1 seul objet au lieu de dizaines de petits traits 3D : beaucoup moins coûteux.
  rose = new THREE.Mesh(
    new THREE.CircleGeometry(1.3, 64),
    new THREE.MeshBasicMaterial({ map: textureRose() })
  );
  rose.rotation.x = -Math.PI / 2; // à plat ; le haut du dessin (N) part vers −Z
  scene.add(rose);

  // Flèche = tige (cylindre) + pointe (cône), construite pointant vers −Z
  materielFleche = new THREE.MeshStandardMaterial({ color: 0xf5a623, metalness: 0.2, roughness: 0.5 });
  const tige = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 16), materielFleche);
  tige.rotation.x = Math.PI / 2;   // le cylindre est vertical par défaut → on le couche
  tige.position.z = 0.05;
  const pointe = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 24), materielFleche);
  pointe.rotation.x = -Math.PI / 2; // la pointe du cône (vers +Y) pointe maintenant vers −Z
  pointe.position.z = -0.7;
  fleche = new THREE.Group();
  fleche.add(tige, pointe);
  fleche.position.y = 0.15;
  scene.add(fleche);

  new ResizeObserver(() => redimensionner(conteneur)).observe(conteneur);
}

/** Dessine la rose (cercle, graduations, N E S O) dans un canvas 2D → texture. */
function textureRose() {
  const taille = 512, c = taille / 2;
  const toile = document.createElement('canvas');
  toile.width = toile.height = taille;
  const g = toile.getContext('2d');

  g.fillStyle = '#222';
  g.beginPath(); g.arc(c, c, c - 4, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#888';
  g.lineWidth = 6;
  g.stroke();

  for (let a = 0; a < 360; a += 15) {
    const long = a % 90 === 0 ? 40 : 18;
    const r = a * Math.PI / 180;
    g.beginPath();
    g.moveTo(c + Math.sin(r) * (c - 10), c - Math.cos(r) * (c - 10));
    g.lineTo(c + Math.sin(r) * (c - 10 - long), c - Math.cos(r) * (c - 10 - long));
    g.lineWidth = a % 90 === 0 ? 6 : 3;
    g.stroke();
  }

  g.font = 'bold 64px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [['N', 0, '#ff4444'], ['E', 90, '#eee'], ['S', 180, '#eee'], ['O', 270, '#eee']].forEach(([lettre, a, couleur]) => {
    const r = a * Math.PI / 180;
    g.fillStyle = couleur;
    g.fillText(lettre, c + Math.sin(r) * (c - 95), c - Math.cos(r) * (c - 95));
  });

  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function redimensionner(conteneur) {
  const largeur = conteneur.clientWidth, hauteur = conteneur.clientHeight;
  if (!largeur || !hauteur) return;
  renderer.setSize(largeur, hauteur);
  camera.aspect = largeur / hauteur;
  camera.updateProjectionMatrix();
  dessiner();
}

/* =========================================================================
 * MISE À JOUR
 * ========================================================================= */

/**
 * Oriente la rose et la flèche, met à jour le texte, puis dessine.
 * Convention Three.js : une rotation positive autour de Y tourne dans le sens
 * inverse des aiguilles d'une montre (vu du dessus). Un angle "boussole"
 * (sens horaire) se met donc avec un signe moins.
 */
function dessiner() {
  if (!renderer) return;
  const cap = capTelephone ?? 0; // sans capteur : on fait comme si on regardait le nord

  rose.rotation.z = deg(cap);                        // le N de la rose reste sur le vrai nord
  const ecart = differenceAngle(cap, capMonument);   // -180..180, positif = à droite
  fleche.rotation.y = -deg(ecart);

  const droitDevant = capTelephone !== null && Math.abs(ecart) < 10;
  materielFleche.color.set(droitDevant ? 0x4caf50 : 0xf5a623);

  if (monumentActuel) {
    let message = `${monumentActuel.nom} : ${Math.round(capMonument)}° (${pointCardinal(capMonument)}), ${formaterDistance(distanceActuelle)}. `;
    if (capTelephone === null) {
      message += 'Aucune boussole détectée : la rose reste au nord (sur PC, simule-la dans DevTools › Sensors).';
    } else if (droitDevant) {
      message += 'Droit devant !';
    } else {
      message += `Tourne-toi de ${Math.round(Math.abs(ecart))}° vers la ${ecart > 0 ? 'droite' : 'gauche'}.`;
    }
    texte.textContent = message;
    texte.classList.toggle('droit-devant', droitDevant);
  }

  renderer.render(scene, camera);
  dernierCapDessine = cap;
}

/** Regroupe plusieurs demandes dans la même image (au plus 1 rendu par rafraîchissement d'écran). */
function demanderRendu() {
  if (rafPrevu) return;
  rafPrevu = true;
  requestAnimationFrame(() => {
    rafPrevu = false;
    dessiner();
  });
}

/* =========================================================================
 * API DU MODULE (utilisée par main.js)
 * ========================================================================= */

export function afficher(conteneur, position, monument) {
  if (!renderer) initialiser(conteneur);
  monumentActuel = monument;
  capMonument = capVers(position, monument);
  distanceActuelle = distanceKm(position, monument);
  actif = true;
  redimensionner(conteneur);
}

export function arreter() {
  actif = false;
}

/** Appelé à chaque événement d'orientation (jusqu'à 60 fois par seconde). */
export function majCap(cap) {
  capTelephone = cap;
  if (!actif) return; // onglet caché : on mémorise seulement
  if (dernierCapDessine !== null && Math.abs(differenceAngle(dernierCapDessine, cap)) < 0.5) return;
  demanderRendu();
}
