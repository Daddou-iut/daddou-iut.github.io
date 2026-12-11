# Instructions pour l'IA — projet GéoLens (TD5)

À donner à l'assistant IA (Claude, Copilot, Cursor…) avant toute demande de modification.

## Contexte
- Projet de TD (R506, IUT), publié sur GitHub Pages (`https://daddou-iut.github.io/TD5/`).
- Testé sur téléphone (Android et iPhone) en HTTPS, et sur PC avec Live Server.
- L'architecture est décrite dans `README.md` : la respecter.

## Règles de code
1. **Pas de build, pas de npm** : HTML + CSS + modules ES, librairies via l'importmap de `index.html`.
2. **Versions figées** : Three.js 0.187.0, Leaflet 2.0.0-beta.6, ml5 1.5.1. Ne jamais utiliser `@latest`.
   Avant d'utiliser une fonction d'une librairie, vérifier qu'elle existe dans CETTE version.
3. **Un fichier = un rôle.** Les modules ne s'importent pas entre eux, sauf `geo.js` et `monuments.js`
   (outils partagés). Seul `main.js` relie les modules.
4. `const` par défaut, `let` si la variable change, jamais `var`.
5. Noms de variables et commentaires **en français**.
6. Commentaires : expliquer le **pourquoi**, pas répéter ce que fait la ligne. Une en-tête par fichier.
7. Texte venant d'Internet (Wikipédia…) : `textContent`, jamais `innerHTML`.
8. Toute API qui peut échouer (caméra, GPS, réseau, modèle IA) doit avoir un cas de secours
   affiché à l'utilisateur. L'app ne doit jamais rester bloquée sur un écran.

## Règles de performance
- Pas de boucle d'animation permanente : rendu à la demande.
- Tout ce qui tourne en continu (caméra, IA) s'arrête quand on quitte l'écran concerné.
- Libérer (`dispose()`) les objets Three.js remplacés.
- `setPixelRatio(Math.min(devicePixelRatio, 2))` pour chaque renderer.

## Format de réponse attendu
- Indiquer les fichiers modifiés et pourquoi.
- Donner le fichier complet si plus de 30 % change, sinon seulement la partie modifiée avec son contexte.
- Proposer un message de commit.
