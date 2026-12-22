# Instructions pour l'IA — projet Écho (TD5)

À donner à l'assistant IA (Claude, Copilot, Cursor…) **avant toute demande de modification**.

## Contexte
- Projet de TD (BUT Informatique, R506, TD5 « IA ») : un assistant pour personnes aveugles ou
  malvoyantes, piloté par des gestes de la main devant la caméra. Il décrit ce qu'il y a devant,
  dit les couleurs, lit le texte, donne l'heure, et prévient des obstacles par des bips graves.
- Utilisé surtout sur téléphone (caméra avant pour les gestes, caméra arrière pour regarder).
- L'architecture et les choix sont décrits dans `README.md` : les lire et les respecter.
- **Utilisateurs aveugles : tout doit marcher sans voir l'écran.** Ce n'est pas un jeu.
- **Proposer et faire valider les idées AVANT de coder** un changement de fonctionnement.

## Règles de code
1. **Pas de npm, pas de build** : HTML + CSS + modules ES.
2. **Versions figées**, jamais `@latest` : `@mediapipe/tasks-vision@1.3.0`, `tesseract.js@6.0.1`.
   Avant d'utiliser une fonction, vérifier qu'elle existe dans CETTE version (`npm pack`, puis lire
   `vision.d.ts` ou `src/`).
3. **`const` par défaut, `let` si la variable change, jamais `var`.**
4. **Un fichier = un rôle.** Seul `js/main.js` relie les modules. `scene.js` et `vue.js` peuvent
   importer `objets.js` / `scene.js` (outils partagés), rien d'autre.
5. Noms, commentaires et textes **en français**. Les phrases dites par la voix sont courtes et neutres.
6. Commentaires : expliquer le **pourquoi**. Une en-tête par fichier.
7. Texte affiché : `textContent`, jamais `innerHTML`.
8. Toute API qui peut échouer (caméra, bascule de caméra, modèles IA, Tesseract, Web Audio, synthèse
   vocale, `localStorage`) a un cas de secours **dit à voix haute**. Le clavier marche toujours.
9. Les noms des objets (et leur hauteur typique) restent dans `js/objets.js`.

## Règles d'accessibilité
- Chaque information passe par la **voix ou le son**. L'écran n'est qu'un complément.
- Les bips d'obstacle restent **graves et doux** (pas d'aigu agressif).
- Toute commande a un équivalent : geste, clavier, bouton (et double-tape pour la caméra).
- Voix : `urgent` seulement pour répondre à une commande ou pour une alerte. Pas de bavardage.

## Règles de performance
- Une seule analyse IA par image (`ia.analyser`), intervalle adaptatif.
- Modèles et Tesseract chargés à la demande. Caméra fermée quand la page est cachée.
- DOM modifié seulement si la valeur change. Nœuds audio ponctuels déconnectés après usage.

## Vérification attendue
- `node` : tests des fonctions pures (`scene.js`, `couleur.js`).
- Chrome (headless possible), avec un faux téléphone à deux caméras (`getUserMedia` remplacé par des
  canvas) et les images de test de MediaPipe (`https://storage.googleapis.com/mediapipe-assets/` :
  `thumb_up.jpg`, `victory.jpg`, `multi_objects.jpg`, `pose.jpg`…). `?debug` expose `window.echo`.
  **Zéro erreur JavaScript.**
- Sur un vrai téléphone : écouter les bips (côté, rythme), tester la bascule de caméra.

## Format de réponse attendu
- Indiquer les fichiers modifiés et pourquoi.
- Dire ce qui a été testé et ce qui ne l'a pas été.
- Proposer un message de commit.
