/**
 * geo.js — les calculs géographiques, sans aucune librairie.
 *
 * Ce fichier ne dépend ni de Three.js ni de Leaflet : ce sont des maths pures.
 * On peut donc le tester tout seul (même dans Node) et le réutiliser partout.
 *
 * Rappel : la Terre est modélisée comme une sphère de rayon 6371 km.
 * L'erreur par rapport à la vraie forme (un ellipsoïde) est inférieure à 0,5 %,
 * largement suffisant pour afficher "1 234 km".
 */

const RAYON_TERRE_KM = 6371;

const enRadians = degres => degres * Math.PI / 180;
const enDegres = radians => radians * 180 / Math.PI;

/**
 * Distance "à vol d'oiseau" entre deux points, en km (formule de haversine).
 * C'est la même formule que map.distance() de Leaflet, utilisée au TD1.
 * @param {{lat:number, lon:number}} a
 * @param {{lat:number, lon:number}} b
 */
export function distanceKm(a, b) {
  const dLat = enRadians(b.lat - a.lat);
  const dLon = enRadians(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2
          + Math.cos(enRadians(a.lat)) * Math.cos(enRadians(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * RAYON_TERRE_KM * Math.asin(Math.sqrt(h));
}

/**
 * Cap initial pour aller de a vers b, en degrés (0 = nord, 90 = est, 180 = sud, 270 = ouest).
 *
 * C'est la direction de départ du plus court chemin sur la sphère (l'orthodromie).
 * Pour La Mecque, c'est exactement la qibla calculée par les applis de prière.
 * Attention : ce n'est PAS la direction d'une ligne droite sur une carte Mercator.
 */
export function capVers(a, b) {
  const lat1 = enRadians(a.lat), lat2 = enRadians(b.lat);
  const dLon = enRadians(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (enDegres(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Points régulièrement espacés le long du plus court chemin entre a et b.
 * Utilisé pour l'arc du globe ET pour la ligne de la carte : les deux vues
 * montrent ainsi le même trajet.
 *
 * Méthode : on passe chaque point en vecteur 3D sur une sphère de rayon 1,
 * puis on fait une interpolation sphérique ("slerp") entre les deux vecteurs.
 *
 * @param {number} nbSegments nombre de segments (64 = courbe lisse et peu coûteuse)
 * @returns {{lat:number, lon:number}[]} nbSegments + 1 points
 */
export function pointsOrthodromie(a, b, nbSegments = 64) {
  const v1 = versVecteur(a);
  const v2 = versVecteur(b);
  const produitScalaire = Math.min(1, Math.max(-1, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]));
  const angle = Math.acos(produitScalaire);

  // Points confondus ou exactement opposés : la formule divise par sin(angle) = 0
  if (Math.sin(angle) < 1e-6) return [{ ...a }, { ...b }];

  const points = [];
  for (let i = 0; i <= nbSegments; i++) {
    const t = i / nbSegments;
    const k1 = Math.sin((1 - t) * angle) / Math.sin(angle);
    const k2 = Math.sin(t * angle) / Math.sin(angle);
    const x = k1 * v1[0] + k2 * v2[0];
    const y = k1 * v1[1] + k2 * v2[1];
    const z = k1 * v1[2] + k2 * v2[2];
    points.push({ lat: enDegres(Math.asin(z)), lon: enDegres(Math.atan2(y, x)) });
  }

  // Si le trajet traverse l'antiméridien (180°), la longitude saute de +180 à -180.
  // On la rend continue pour que Leaflet ne trace pas un trait à travers toute la carte.
  for (let i = 1; i < points.length; i++) {
    while (points[i].lon - points[i - 1].lon > 180) points[i].lon -= 360;
    while (points[i].lon - points[i - 1].lon < -180) points[i].lon += 360;
  }
  return points;
}

/** lat/lon → vecteur unitaire, repère "géo" : z vers le pôle Nord (comme au TD3, avant l'adaptation à Three.js). */
function versVecteur({ lat, lon }) {
  const la = enRadians(lat), lo = enRadians(lon);
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
}

/** 1234.5 → "1 235 km", 0.42 → "420 m" */
export function formaterDistance(km) {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${Math.round(km).toLocaleString('fr-FR')} km`;
}

/** 95 → "E", 230 → "SO". 8 secteurs de 45°, centrés sur chaque direction. */
export function pointCardinal(cap) {
  const noms = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return noms[Math.round(cap / 45) % 8];
}

/**
 * Plus petite différence signée entre deux angles, dans [-180, 180].
 * Exemple : de 350° à 10°, la différence est +20° (et pas -340°).
 */
export function differenceAngle(de, vers) {
  return ((vers - de + 540) % 360) - 180;
}
