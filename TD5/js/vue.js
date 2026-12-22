/**
 * vue.js — ce que voient les personnes VOYANTES qui accompagnent (ou le prof pendant la
 * démo) : par-dessus la vidéo, les objets détectés, l'obstacle qui bipe, la main et les
 * bandes du balayage. L'utilisateur aveugle n'en a pas besoin : tout passe par le son.
 *
 * Les coordonnées reçues sont déjà dans le sens de l'utilisateur (miroir appliqué),
 * comme la vidéo affichée (retournée en CSS pour la caméra avant).
 */

import { distanceTexte } from './scene.js';

/** Liaisons entre les 21 points de la main (numérotation MediaPipe). */
const OS_MAIN = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

let toile, ctx;

export function initVue(canvas) {
  toile = canvas;
  ctx = toile.getContext('2d');
}

function ajusterTaille() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const l = Math.round(toile.clientWidth * ratio), h = Math.round(toile.clientHeight * ratio);
  if (toile.width !== l || toile.height !== h) {
    toile.width = l;
    toile.height = h;
  }
  return ratio;
}

/**
 * etat = { objets, obstacle (objet qui bipe ou null), main (résultat brut ou null),
 *          miroir, bandes (afficher les bandes du balayage), viseur (carré central) }
 */
export function dessiner({ objets, obstacle, main, miroir, bandes, viseur }) {
  const ratio = ajusterTaille();
  const L = toile.width, H = toile.height;
  ctx.clearRect(0, 0, L, H);

  if (bandes) {
    ctx.fillStyle = 'rgba(92, 225, 230, 0.10)';
    ctx.fillRect(0, 0, L * 0.34, H);
    ctx.fillRect(L * 0.66, 0, L * 0.34, H);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(L * 0.4, 0, L * 0.2, H);
  }
  if (viseur) {
    const cote = Math.min(L, H) * 0.35;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = 2 * ratio;
    ctx.setLineDash([8 * ratio, 6 * ratio]);
    ctx.strokeRect((L - cote) / 2, (H - cote) / 2, cote, cote);
    ctx.setLineDash([]);
  }

  ctx.font = `600 ${Math.round(14 * ratio)}px system-ui, sans-serif`;
  ctx.textBaseline = 'bottom';
  for (const o of objets ?? []) {
    const enAlerte = obstacle && o === obstacle;
    const couleur = enAlerte ? '#ff8a3d' : o.obstacle ? '#f2c14e' : '#dfe7f2';
    const x = o.boite.x * L, y = o.boite.y * H, l = o.boite.l * L, h = o.boite.h * H;
    ctx.strokeStyle = couleur;
    ctx.lineWidth = (enAlerte ? 4 : 2) * ratio;
    ctx.strokeRect(x, y, l, h);
    const texte = `${o.nom}${o.distance !== null ? ` · ${distanceTexte(o.distance).replace('à environ ', '~')}` : ''}`;
    const largeur = ctx.measureText(texte).width + 10 * ratio;
    const ty = Math.max(20 * ratio, y);
    ctx.fillStyle = couleur;
    ctx.fillRect(x, ty - 20 * ratio, largeur, 20 * ratio);
    ctx.fillStyle = '#0b1018';
    ctx.fillText(texte, x + 5 * ratio, ty - 3 * ratio);
  }

  if (main?.presente) {
    const p = main.points;
    const px = (i) => (miroir ? 1 - p[i].x : p[i].x) * L;
    const py = (i) => p[i].y * H;
    ctx.strokeStyle = '#5ce1e6';
    ctx.lineWidth = 3 * ratio;
    ctx.beginPath();
    for (const [a, b] of OS_MAIN) {
      ctx.moveTo(px(a), py(a));
      ctx.lineTo(px(b), py(b));
    }
    ctx.stroke();
    ctx.fillStyle = '#ff8a3d';
    for (let i = 0; i < p.length; i++) {
      ctx.beginPath();
      ctx.arc(px(i), py(i), 3.5 * ratio, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
