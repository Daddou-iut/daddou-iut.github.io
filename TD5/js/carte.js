/**
 * carte.js — carte Leaflet 2 (comme au TD1) : toi, le monument et le trajet.
 *
 * Remarque : la ligne apparaît COURBE. Ce n'est pas un bug. Elle suit le plus
 * court chemin sur la sphère (le même que l'arc du globe), et la projection
 * Mercator des cartes web déforme ce chemin. C'est la route que suivent
 * réellement les avions.
 *
 * Optimisation : la carte n'est créée qu'à la première ouverture de l'onglet.
 * Si l'utilisateur ne l'ouvre jamais, aucune tuile n'est téléchargée.
 */
import { LeafletMap, TileLayer, Marker, CircleMarker, Polyline, LayerGroup } from 'leaflet';
import { pointsOrthodromie } from './geo.js';

let carte = null;
let calque = null; // regroupe marqueurs + trajet pour tout effacer d'un coup

export function afficher(conteneur, position, monument) {
  const trajet = pointsOrthodromie(position, monument, 64).map(p => [p.lat, p.lon]);

  if (!carte) {
    carte = new LeafletMap(conteneur, { worldCopyJump: true });
    new TileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; contributeurs OpenStreetMap'
    }).addTo(carte);
    calque = new LayerGroup().addTo(carte);
  }

  // L'onglet vient d'apparaître : Leaflet doit remesurer son conteneur
  // (pendant qu'il était caché, sa taille valait 0).
  carte.invalidateSize();
  // On fixe la vue AVANT d'ajouter les tracés : Leaflet a besoin d'une vue pour les dessiner.
  carte.fitBounds(trajet, { padding: [30, 30] });

  calque.clearLayers();
  new Polyline(trajet, { color: '#f5a623', weight: 3, dashArray: '8 6' }).addTo(calque);
  new CircleMarker([position.lat, position.lon], { radius: 8, color: '#fff', weight: 2, fillColor: '#3399ff', fillOpacity: 1 })
    .bindPopup(position.parDefaut ? 'Position par défaut (Nice)' : 'Toi')
    .addTo(calque);
  // Le dernier point du trajet plutôt que monument.lon : si le trajet passe
  // l'antiméridien, sa longitude a été "déroulée" et le marqueur doit suivre.
  new Marker(trajet[trajet.length - 1])
    .bindPopup(`<b>${monument.nom}</b><br>${monument.ville}`)
    .addTo(calque);
}
