/**
 * camera.js — ouvrir la caméra avant ou arrière, basculer de l'une à l'autre, capturer une image.
 *
 * Un navigateur ne sait pas filmer avec les DEUX caméras à la fois (impossible sur
 * iPhone, rare sur Android) : on ferme l'une avant d'ouvrir l'autre. La bascule prend
 * environ une demi-seconde.
 *
 * Sur un PC, il n'y a souvent qu'une webcam : elle sert alors à tout (gestes ET regard).
 */

let flux = null;
let nombreCameras = null;

/** Résolution demandée : plus grande à l'arrière, pour lire du texte. */
const RESOLUTIONS = {
  avant: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
  arriere: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
};

export function arreterCamera(video) {
  flux?.getTracks().forEach((piste) => piste.stop());
  flux = null;
  if (video) video.srcObject = null;
}

/**
 * Ouvre la caméra voulue ('avant' ou 'arriere').
 * Renvoie { face, miroir } : la caméra réellement obtenue, et s'il faut retourner l'image
 * (une caméra tournée vers l'utilisateur le filme « en miroir »).
 */
export async function ouvrirCamera(video, voulue) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Caméra non disponible (il faut HTTPS)');
  // iOS refuse d'ouvrir une deuxième caméra tant que la première tourne.
  arreterCamera(video);
  const { facingMode, ...taille } = RESOLUTIONS[voulue];
  flux = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facingMode }, ...taille } });
  video.srcObject = flux;
  await video.play();
  const reglages = flux.getVideoTracks()[0]?.getSettings?.() ?? {};
  if (nombreCameras === null) nombreCameras = await compterCameras();
  // On a demandé l'arrière et obtenu l'avant : l'appareil n'a qu'une caméra utilisable.
  if (voulue === 'arriere' && reglages.facingMode === 'user') nombreCameras = 1;
  // Sur PC, facingMode est souvent absent : une webcam regarde l'utilisateur, donc miroir.
  const face = reglages.facingMode === 'environment' ? 'arriere' : reglages.facingMode === 'user' ? 'avant' : voulue;
  return { face, miroir: reglages.facingMode !== 'environment' };
}

async function compterCameras() {
  try {
    const appareils = await navigator.mediaDevices.enumerateDevices();
    return appareils.filter((a) => a.kind === 'videoinput').length;
  } catch {
    return null;
  }
}

/** Vrai quand l'appareil n'a qu'une caméra (PC) : pas de bascule possible. */
export function uneSeuleCamera() {
  return nombreCameras !== null && nombreCameras <= 1;
}

/**
 * Copie l'image courante dans un canvas.
 * carre : si donné (entre 0 et 1), seulement le carré central de cette taille relative.
 */
export function capturer(video, { carre = null } = {}) {
  const l = video.videoWidth, h = video.videoHeight;
  let sx = 0, sy = 0, sl = l, sh = h;
  if (carre) {
    const cote = Math.round(Math.min(l, h) * carre);
    sx = Math.round((l - cote) / 2);
    sy = Math.round((h - cote) / 2);
    sl = sh = cote;
  }
  const toile = document.createElement('canvas');
  toile.width = sl;
  toile.height = sh;
  toile.getContext('2d', { willReadFrequently: true }).drawImage(video, sx, sy, sl, sh, 0, 0, sl, sh);
  return toile;
}
