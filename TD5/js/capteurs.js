/**
 * capteurs.js — caméra, position et cap boussole du téléphone.
 *
 * Reprend :
 *   - TD4 : getUserMedia pour la caméra arrière ;
 *   - TD1/TD4 : watchPosition pour la position ;
 *   - TD2/TD4 : deviceorientation pour l'orientation.
 *
 * Toutes ces API exigent HTTPS (GitHub Pages) ou localhost.
 */

/**
 * Position utilisée tant que le GPS n'a pas répondu, ou s'il est refusé :
 * place Masséna, Nice. L'app reste ainsi utilisable sur PC ou en salle.
 */
export const POSITION_PAR_DEFAUT = { lat: 43.6977, lon: 7.2703, precision: null, parDefaut: true };

/* =========================================================================
 * CAMÉRA
 * ========================================================================= */

/**
 * Démarre la caméra arrière dans la balise <video>.
 * On demande seulement 640×480 : l'IA travaille en 224×224, une image
 * Full HD ne ferait que consommer de la batterie et du processeur pour rien.
 */
export async function demarrerCamera(video) {
  if (video.srcObject) return; // déjà démarrée
  const flux = await navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { ideal: 'environment' }, // caméra arrière (si elle existe, sinon webcam)
      width: { ideal: 640 },
      height: { ideal: 480 }
    },
    audio: false
  });
  video.srcObject = flux;
  await video.play();
}

/** Coupe vraiment la caméra (le voyant s'éteint) : utile hors de l'écran de scan. */
export function arreterCamera(video) {
  if (!video.srcObject) return;
  video.srcObject.getTracks().forEach(piste => piste.stop());
  video.srcObject = null;
}

/* =========================================================================
 * POSITION
 * ========================================================================= */

/**
 * Suit la position et appelle surChangement({lat, lon, precision, parDefaut}).
 *
 * enableHighAccuracy: false → le téléphone se contente du Wi-Fi et des antennes
 * (précision ~50 m à 1 km) au lieu d'allumer la puce GPS. Nos monuments sont à
 * des centaines de km : une précision de 1 km suffit et la batterie dure plus.
 */
export function suivrePosition(surChangement) {
  if (!('geolocation' in navigator)) {
    surChangement(POSITION_PAR_DEFAUT);
    return;
  }
  navigator.geolocation.watchPosition(
    pos => surChangement({
      lat: pos.coords.latitude,
      lon: pos.coords.longitude,
      precision: pos.coords.accuracy, // en mètres
      parDefaut: false
    }),
    erreur => {
      console.warn('Géolocalisation indisponible :', erreur.message);
      surChangement(POSITION_PAR_DEFAUT);
    },
    { enableHighAccuracy: false, maximumAge: 60000, timeout: 20000 }
  );
}

/* =========================================================================
 * CAP BOUSSOLE
 * ========================================================================= */

/**
 * Sur iPhone (et dans les Chrome récents, qui ont aussi requestPermission),
 * l'orientation peut exiger une autorisation explicite.
 * Cette fonction doit être appelée DIRECTEMENT dans le clic de l'utilisateur,
 * avant tout autre `await`, sinon Safari refuse.
 * @returns {Promise<boolean>} true si on a le droit d'écouter l'orientation
 */
export async function demanderPermissionOrientation() {
  const DOE = window.DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === 'function') {
    try {
      return (await DOE.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }
  return true; // navigateur sans demande d'autorisation
}

/**
 * Appelle surChangement(cap) à chaque mouvement, avec cap en degrés (0 = nord).
 *
 * Trois cas selon l'appareil :
 *   - iPhone : event.webkitCompassHeading donne directement le cap ;
 *   - Android (Chrome) : l'événement "deviceorientationabsolute" donne alpha
 *     par rapport au nord, on en déduit le cap ;
 *   - PC : pas de capteur. Les DevTools (⋮ › More tools › Sensors) simulent
 *     un "deviceorientation" relatif, qu'on accepte faute de mieux.
 *
 * Le cap est lissé (filtre passe-bas) pour que la flèche ne tremble pas.
 * Le lissage se fait sur sin/cos et pas sur l'angle : sinon, la moyenne de
 * 359° et 1° donnerait 180°, soit l'opposé !
 */
export function suivreCap(surChangement) {
  const LISSAGE = 0.15; // 0 = figé, 1 = aucun lissage
  let absoluRecu = false;
  let sx = null, cx = null;

  function transmettre(capBrut) {
    if (capBrut == null || Number.isNaN(capBrut)) return;
    const r = capBrut * Math.PI / 180;
    if (sx === null) {
      sx = Math.sin(r);
      cx = Math.cos(r);
    } else {
      sx += LISSAGE * (Math.sin(r) - sx);
      cx += LISSAGE * (Math.cos(r) - cx);
    }
    surChangement((Math.atan2(sx, cx) * 180 / Math.PI + 360) % 360);
  }

  window.addEventListener('deviceorientationabsolute', e => {
    if (e.alpha == null) return;
    absoluRecu = true;
    transmettre(capDepuisAngles(e.alpha, e.beta, e.gamma));
  });

  window.addEventListener('deviceorientation', e => {
    if (typeof e.webkitCompassHeading === 'number') {
      transmettre(e.webkitCompassHeading); // iPhone
    } else if ((e.absolute || !absoluRecu) && e.alpha != null) {
      transmettre(capDepuisAngles(e.alpha, e.beta, e.gamma));
    }
  });
}

/**
 * Cap (direction visée par l'arrière du téléphone) à partir des angles d'Euler.
 * Formule de la spécification W3C "DeviceOrientation Event" (annexe sur le
 * calcul du cap boussole). Elle reste juste que le téléphone soit tenu
 * debout (caméra vers l'avant) ou incliné.
 *
 * Téléphone posé à plat : l'arrière vise le sol, il n'y a plus de direction
 * horizontale. On prend alors la direction du haut de l'écran : 360 - alpha.
 */
function capDepuisAngles(alpha, beta, gamma) {
  const a = alpha * Math.PI / 180;
  const b = (beta ?? 0) * Math.PI / 180;
  const g = (gamma ?? 0) * Math.PI / 180;

  // Projection horizontale de l'axe "arrière du téléphone"
  const vx = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
  const vy = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);

  if (Math.hypot(vx, vy) < 0.2) return (360 - alpha) % 360; // presque à plat
  return (Math.atan2(vx, vy) * 180 / Math.PI + 360) % 360;
}
