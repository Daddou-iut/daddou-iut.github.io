/**
 * lecture.js — « Lis-moi le texte » : reconnaissance de caractères (OCR) avec Tesseract.js.
 *
 * Tesseract est un réseau de neurones (LSTM) qui lit le texte imprimé. Il tourne dans
 * le navigateur (WebAssembly, dans un Worker : la page ne gèle pas pendant la lecture).
 * Il n'est téléchargé qu'à la première lecture (~5 Mo avec le français), puis gardé.
 * Limites : texte imprimé assez gros, bien éclairé, pas trop penché. L'écriture à la
 * main n'est pas lue.
 */

// Version FIGÉE : l'API (createWorker, recognize) a été vérifiée dans les sources de cette version.
const VERSION = '6.0.1';
const URL_TESSERACT = `https://cdn.jsdelivr.net/npm/tesseract.js@${VERSION}/dist/tesseract.esm.min.js`;

let travailleur = null;
let chargement = null;

/** Charge Tesseract et le français (une seule fois, même si on appelle plusieurs fois). */
export function preparerLecture() {
  chargement ??= (async () => {
    const { default: Tesseract } = await import(URL_TESSERACT);
    travailleur = await Tesseract.createWorker('fra');
  })().catch((erreur) => {
    chargement = null; // on pourra réessayer (réseau revenu)
    throw erreur;
  });
  return chargement;
}

export function lecturePrete() {
  return Boolean(travailleur);
}

/**
 * Garde les lignes qui ressemblent à du texte. Sur une photo, Tesseract « lit » aussi
 * des bouts de motifs (« |~/ ; ») : une ligne doit avoir au moins 2 lettres ou chiffres,
 * et en être composée aux deux tiers.
 */
function nettoyer(texte) {
  return texte
    .split('\n')
    .map((ligne) => ligne.replace(/\s+/g, ' ').trim())
    .filter((ligne) => {
      const utiles = (ligne.match(/[A-Za-zÀ-ÿ0-9]/g) ?? []).length;
      return utiles >= 2 && utiles / ligne.replace(/ /g, '').length >= 0.66;
    })
    .join('. ');
}

/** Lit le texte d'une image (canvas). Renvoie '' si rien de lisible. */
export async function lireTexte(image) {
  await preparerLecture();
  const { data } = await travailleur.recognize(image);
  return nettoyer(data.text ?? '');
}
