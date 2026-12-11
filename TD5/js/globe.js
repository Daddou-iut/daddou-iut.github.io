/**
 * globe.js — la Terre 3D du TD3, avec ta position, le monument et le trajet entre les deux.
 *
 * Optimisation "rendu à la demande" : il n'y a PAS de boucle d'animation.
 * La scène ne change que quand l'utilisateur fait tourner le globe, quand la
 * taille change ou quand on affiche un nouveau monument : on ne dessine qu'à
 * ces moments-là. Résultat : 0 % de calcul quand on ne touche à rien.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { pointsOrthodromie } from './geo.js';

/** Texture reprise du TD3 (chemin relatif à TD5/index.html) : pas de copie en double dans le dépôt. */
const CHEMIN_TEXTURE = '../TD3/earth_day_4096.jpg';
const RAYON = 1;

let renderer, scene, camera, controles;
let terre;
let groupeTrajet; // marqueurs + arc, vidé à chaque nouveau monument

/**
 * lat/lon → position 3D sur la sphère (fonction du TD3).
 * Three.js a l'axe Y vers le haut (pas Z) : la formule "géo" z = sin(lat) va
 * dans Y, et la formule y va dans Z AVEC un signe moins (sinon la Terre est en miroir).
 */
function latLonVersVecteur(lat, lon, rayon) {
  const la = THREE.MathUtils.degToRad(lat);
  const lo = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(
    rayon * Math.cos(la) * Math.cos(lo),
    rayon * Math.sin(la),
    -rayon * Math.cos(la) * Math.sin(lo)
  );
}

/** Création de la scène, une seule fois (au premier affichage de l'onglet). */
function initialiser(conteneur) {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  // Un écran de téléphone a souvent un devicePixelRatio de 3 : on plafonne à 2,
  // la différence ne se voit pas mais cela fait 2,25 fois moins de pixels à calculer.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  conteneur.append(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070d);
  camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);

  // MeshBasicMaterial : pas d'éclairage à calculer, et toute la Terre reste lisible
  // (au TD3, la lumière laissait une face dans l'ombre, gênant pour repérer un lieu).
  const texture = new THREE.TextureLoader().load(
    CHEMIN_TEXTURE,
    () => dessiner(), // quand l'image arrive, on redessine
    undefined,
    () => { // texture introuvable : on garde une Terre bleue unie plutôt qu'un écran noir
      console.warn(`Texture introuvable : ${CHEMIN_TEXTURE}`);
      terre.material.map = null;
      terre.material.color.set(0x2a5caa);
      terre.material.needsUpdate = true;
      dessiner();
    }
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy(); // texture nette vers les pôles

  terre = new THREE.Mesh(
    new THREE.SphereGeometry(RAYON, 64, 32),
    new THREE.MeshBasicMaterial({ map: texture })
  );
  scene.add(terre);

  groupeTrajet = new THREE.Group();
  scene.add(groupeTrajet);

  controles = new OrbitControls(camera, renderer.domElement);
  controles.enablePan = false;
  controles.minDistance = 1.4;
  controles.maxDistance = 6;
  controles.addEventListener('change', dessiner); // rendu à la demande

  // Le conteneur change de taille (rotation du téléphone, onglet affiché…)
  new ResizeObserver(() => redimensionner(conteneur)).observe(conteneur);
}

function redimensionner(conteneur) {
  const largeur = conteneur.clientWidth, hauteur = conteneur.clientHeight;
  if (!largeur || !hauteur) return; // onglet caché : taille 0, on ne fait rien
  renderer.setSize(largeur, hauteur);
  camera.aspect = largeur / hauteur;
  camera.updateProjectionMatrix();
  dessiner();
}

function dessiner() {
  renderer.render(scene, camera);
}

/** Libère la mémoire de la carte graphique occupée par les anciens objets. */
function viderTrajet() {
  groupeTrajet.traverse(objet => {
    objet.geometry?.dispose();
    objet.material?.dispose();
  });
  groupeTrajet.clear();
}

/**
 * Affiche le globe avec le trajet position → monument.
 * @param {HTMLElement} conteneur div de l'onglet
 * @param {{lat:number, lon:number}} position
 * @param {object} monument
 */
export function afficher(conteneur, position, monument) {
  if (!renderer) initialiser(conteneur);
  viderTrajet();

  // Marqueurs : petites sphères posées juste au-dessus de la surface
  const geoMarqueur = new THREE.SphereGeometry(0.018, 16, 16);
  const toi = new THREE.Mesh(geoMarqueur, new THREE.MeshBasicMaterial({ color: 0x3399ff }));
  toi.position.copy(latLonVersVecteur(position.lat, position.lon, RAYON * 1.01));
  const cible = new THREE.Mesh(geoMarqueur.clone(), new THREE.MeshBasicMaterial({ color: 0xff3333 }));
  cible.position.copy(latLonVersVecteur(monument.lat, monument.lon, RAYON * 1.01));
  groupeTrajet.add(toi, cible);

  // Arc : le plus court chemin, qui "décolle" d'autant plus que le trajet est long
  const points = pointsOrthodromie(position, monument, 64);
  const longueur = toi.position.angleTo(cible.position) / Math.PI; // 0 (même lieu) → 1 (antipodes)
  const hauteurMax = 0.03 + 0.25 * longueur;
  const points3D = points.map((p, i) => {
    const t = i / (points.length - 1);
    const altitude = RAYON * 1.01 + hauteurMax * Math.sin(Math.PI * t);
    return latLonVersVecteur(p.lat, p.lon, altitude);
  });
  // Un tube plutôt qu'une ligne : en WebGL, l'épaisseur des lignes est toujours de 1 pixel
  const courbe = new THREE.CatmullRomCurve3(points3D);
  const arc = new THREE.Mesh(
    new THREE.TubeGeometry(courbe, 64, 0.006, 6, false),
    new THREE.MeshBasicMaterial({ color: 0xf5a623 })
  );
  groupeTrajet.add(arc);

  // La caméra se place face au milieu du trajet, pour voir les deux points
  const milieu = points3D[Math.floor(points3D.length / 2)].clone().normalize();
  camera.position.copy(milieu.multiplyScalar(longueur > 0.5 ? 4 : 3));
  controles.target.set(0, 0, 0);
  controles.update(); // déclenche "change" → dessiner()

  redimensionner(conteneur);
}
