# GéoLens — TD5 (R506 · IA)

**Vise un monument, l'app te dit où il est.**

Tu pointes la caméra du téléphone vers un monument, en vrai ou en photo sur un écran.
Une IA entraînée avec Teachable Machine le reconnaît. L'app affiche alors :

- sa fiche Wikipédia (photo, résumé, lien), son drapeau, sa distance et sa direction ;
- **Globe** : le monument et toi sur la Terre 3D du TD3, reliés par le plus court chemin ;
- **Carte** : le même trajet sur une carte Leaflet (TD1) ;
- **Boussole** : une flèche 3D qui pointe vers le vrai monument quand tu tournes sur toi-même (TD2 + TD4).
  Pour La Mecque, cette direction est la **qibla**.

Monuments reconnus : Tour Eiffel, Colisée, Statue de la Liberté, Big Ben, Taj Mahal, La Mecque (Masjid al-Haram).

Démo : `https://daddou-iut.github.io/TD5/` (à ouvrir sur le téléphone, HTTPS obligatoire).

---

## 1. Mise en route

1. Copier le dossier `TD5/` à la racine du dépôt `daddou-iut.github.io` (à côté de `TD3/`).
2. Entraîner le modèle et le mettre dans `TD5/model/` (voir [section 4](#4-entraîner-le-modèle-teachable-machine)).
   Sans modèle, l'app fonctionne quand même grâce au **mode test** (liste déroulante sur l'écran de scan).
3. Tester en local avec Live Server sur PC, puis pousser et tester sur le téléphone :
   ```bash
   git add TD5/
   git commit -m "TD5 : GéoLens, reconnaissance de monuments par IA + globe, carte et boussole"
   git push
   ```
4. Ouvrir `https://daddou-iut.github.io/TD5/` sur le téléphone, appuyer sur **Démarrer**, tout autoriser.

> La caméra, le GPS et la boussole ne marchent qu'en **HTTPS** (ou `localhost`).
> Sur le téléphone, il faut donc passer par GitHub Pages, pas par l'IP de Live Server.

---

## 2. Architecture

```
TD5/
├── index.html        3 écrans (accueil, scan, résultat) + importmap
├── style.css
├── model/            export Teachable Machine : model.json, weights.bin, metadata.json
└── js/
    ├── main.js       chef d'orchestre : écrans, état, liens entre modules
    ├── capteurs.js   caméra, position, cap boussole          ← TD1, TD2, TD4
    ├── ia.js         ml5 + modèle Teachable Machine          ← nouveau (TD5)
    ├── monuments.js  liste des monuments (lien avec les classes de l'IA)
    ├── wiki.js       fiche Wikipédia (API REST)              ← fetch REST des TD1/TD3
    ├── geo.js        distance, cap, plus court chemin        ← maths pures, TD1/TD3
    ├── globe.js      Terre 3D + trajet                       ← TD3
    ├── carte.js      carte Leaflet + trajet                  ← TD1
    └── boussole.js   rose des vents + flèche 3D              ← TD2, TD4
```

La texture de la Terre est lue dans `../TD3/earth_day_4096.jpg` : elle n'est pas copiée une deuxième fois dans le dépôt.

### Déroulé

```
Démarrer ──► autorisations (orientation iOS, caméra, position)
   │
   ▼
Scan : caméra ──► carré central 224×224 ──► IA (5 fois/s) ──► jauge
   │                                                          │
   │        même monument, confiance ≥ 85 %, 5 fois de suite (≈ 1 s)
   ▼
Résultat : fiche locale tout de suite, fiche Wikipédia quand elle arrive
   ├── Globe     (rendu à la demande)
   ├── Carte     (créée à la 1re ouverture)
   └── Boussole  (redessinée quand le cap change)
```

### Qui fait quoi

| Module | Entrée | Sortie |
|---|---|---|
| `capteurs.js` | API du navigateur | flux vidéo, `{lat, lon, precision}`, cap en degrés (lissé) |
| `ia.js` | `<video>` | label + confiance à chaque analyse, puis le label validé |
| `monuments.js` | label de l'IA | objet monument (coordonnées, page wiki, pays) |
| `geo.js` | 2 positions | distance (km), cap (°), points du plus court chemin |
| `wiki.js` | monument | `{titre, resume, image, lien}` (avec secours hors ligne) |
| `globe.js` / `carte.js` / `boussole.js` | position + monument | une vue dans un onglet |

`main.js` est le seul fichier qui connaît tous les autres. Les modules ne se parlent pas entre eux,
ce qui permet de modifier ou de remplacer une vue sans toucher au reste.

---

## 3. Technologies

| Quoi | Version | Rôle |
|---|---|---|
| Three.js | 0.187.0 | globe et boussole 3D (même version que le TD2) |
| Leaflet | 2.0.0-beta.6 | carte (classes `LeafletMap`, `Marker`, `Polyline`… comme au TD1) |
| ml5.js | 1.5.1 | fait tourner le modèle dans le navigateur (TensorFlow.js) |
| Teachable Machine | — | entraînement du modèle, sans code |
| API REST Wikipédia | `page/summary` | photo, résumé, lien ; sans clé |
| flagcdn | — | drapeaux (comme au TD3) |
| Web APIs | — | `getUserMedia`, `geolocation`, `deviceorientation`, `speechSynthesis` |

Pas de npm ni de build : modules ES et importmap, comme dans les TD précédents. Les versions sont **figées**
(jamais `@latest`) pour qu'une mise à jour ne casse pas le projet.

---

## 4. Entraîner le modèle (Teachable Machine)

1. Aller sur <https://teachablemachine.withgoogle.com/train/image> → *Standard image model*.
2. Créer **7 classes** avec exactement ces noms (majuscules et accents sans importance) :
   `Tour Eiffel`, `Colisée`, `Statue de la Liberté`, `Big Ben`, `Taj Mahal`, `La Mecque`, `Rien`.
3. Pour chaque monument, environ **40 à 60 images** : avec la *Webcam*, en visant des photos du monument
   affichées sur un écran (plusieurs photos, angles, distances, luminosités).
   C'est volontaire : on s'entraîne dans les mêmes conditions que la démo en classe.
4. Classe **`Rien`** (indispensable) : la salle, des murs, des visages, un bureau, un écran sans monument…
   Sans elle, l'IA est obligée de choisir un monument et en "voit" partout.
5. *Train Model*, puis tester dans l'aperçu à droite.
6. *Export Model* → onglet *Tensorflow.js* → **Download** → dézipper dans `TD5/model/`
   (on doit avoir `TD5/model/model.json`, `weights.bin`, `metadata.json`).

> Si tu entraînes avec des fichiers importés (*Upload*) au lieu de la webcam, mets `MIROIR = false`
> dans `js/ia.js` : les images webcam de Teachable Machine sont retournées comme dans un miroir, pas les fichiers.

**Ajouter un monument** : une classe de plus dans Teachable Machine, et un objet de plus dans `js/monuments.js`
dont l'`id` est le nom de la classe en minuscules, sans accents, espaces remplacés par `_`.

---

## 5. Choix d'optimisation (et pourquoi)

Le téléphone fait tourner une caméra, un réseau de neurones et de la 3D. Chaque choix ci-dessous vise à ne
calculer **que ce qui sert**.

| Choix | Pourquoi |
|---|---|
| ml5 (1,2 Mo compressé) chargé **en arrière-plan** par `ia.js` | la page s'affiche tout de suite ; l'IA est souvent prête avant le clic sur Démarrer |
| ml5 **pas téléchargé** s'il n'y a pas de modèle | inutile de charger 5 Mo pour le mode test |
| Caméra en **640×480** | l'IA travaille en 224×224 : le Full HD ne ferait que vider la batterie |
| Analyse **5 fois par seconde**, pas 30 | la scène bouge peu ; même résultat, téléphone moins chaud |
| **Une seule analyse à la fois** | si le téléphone est lent, on saute un tour au lieu d'empiler du retard |
| Découpe **carrée centrale** faite à la main | ml5 étirerait l'image ; Teachable Machine s'entraîne sur un carré central → meilleure précision |
| Validation sur **5 résultats identiques** ≥ 85 % | évite qu'un reflet ou une image floue déclenche un faux résultat |
| Caméra et IA **coupées** hors de l'écran de scan et quand l'app passe en arrière-plan | batterie ; le voyant de la caméra s'éteint |
| Globe : **rendu à la demande** (pas de boucle) | 0 calcul quand on ne touche pas au globe |
| Boussole : redessinée seulement si le cap bouge de **> 0,5°**, au plus 1 fois par image | les capteurs envoient jusqu'à 60 événements/s |
| `setPixelRatio(min(dpr, 2))` | un écran à ×3 coûterait 2,25 fois plus de pixels pour une différence invisible |
| Rose des vents = **1 disque texturé** (canvas) | au lieu de dizaines de petits objets 3D |
| `dispose()` des anciens objets 3D | sinon la mémoire de la carte graphique grossit à chaque scan |
| Carte Leaflet créée **à la 1re ouverture** de l'onglet | aucune tuile téléchargée si on ne l'ouvre jamais |
| GPS en **basse précision** (`enableHighAccuracy: false`) | les monuments sont à des centaines de km : 1 km de précision suffit, la puce GPS reste éteinte |
| Vues redessinées seulement si on a bougé de **> 1 km** | le GPS envoie des positions qui varient de quelques mètres en permanence |
| Fiche Wikipédia **en cache**, délai max 5 s, texte de secours | rescanner ne refait pas de requête ; l'app marche même sans Wikipédia |
| Cap **lissé sur sin/cos** | la flèche ne tremble pas, et la moyenne de 359° et 1° donne bien 0° (et pas 180°) |

Piste d'amélioration : la texture du TD3 fait 4096×2048 (~40 Mo en mémoire graphique avec les mipmaps).
Une version 2048×1024 suffirait sur un téléphone.

---

## 6. Fonctionnement et limites

- **L'IA ne connaît que ses classes.** Elle ne "comprend" pas ce qu'est un monument : elle reconnaît des images
  proches de celles de l'entraînement. Une photo très différente (de nuit, vue aérienne) peut échouer.
  La classe `Rien` et le seuil de 85 % limitent les faux positifs. Monter le seuil donne moins d'erreurs mais
  plus de « je cherche… ».
- **Tout se passe sur le téléphone** : aucune image n'est envoyée à un serveur.
- **Direction = plus court chemin sur la sphère** (orthodromie). C'est pour ça que la ligne est courbe sur la
  carte : la projection Mercator déforme ce chemin. C'est la vraie route des avions, et le calcul des applis de qibla.
- **Nord magnétique ≠ nord géographique.** Les boussoles des téléphones donnent le nord magnétique.
  L'écart (déclinaison) est d'environ 2 à 3° à Nice, négligeable ici. Près d'un objet métallique ou d'un aimant,
  la boussole peut être fausse de plusieurs dizaines de degrés : faire un « 8 » avec le téléphone pour la recalibrer.
- **Sans GPS** (refusé, ou sur PC) : position par défaut place Masséna, Nice, signalée dans la fiche.
- **Sans boussole** (PC) : la rose reste au nord ; on peut simuler l'orientation dans
  Chrome DevTools › ⋮ › More tools › **Sensors**.
- L'app est pensée pour le **mode portrait**.

### Pièges de ml5 1.5.1 rencontrés (vérifiés dans son code source et en test)

1. `ml5.imageClassifier('./model/model.json')` charge **MobileNet** sans erreur : il faut une URL absolue.
   → `new URL('../model/model.json', import.meta.url).href`
2. Sans p5.js, `ml5.imageClassifier()` renvoie une **promesse** : il faut `await`.
3. Si le modèle ne se charge pas, ml5 ne lève pas d'erreur : il range l'erreur dans `classifieur.model`.
   → on vérifie nous-mêmes.

---

## 7. Démarche IA (TD5)

Le projet a été construit avec une IA (Claude), en suivant les trois modes vus en cours :

- **Prompting** : prompt structuré *contexte* (TD R506, stack des TD1-4, déploiement GitHub Pages),
  *besoin* (reconnaître un monument puis le situer), *détails* (3 vues, réutilisation des TD, optimisation),
  *format* (fichiers séparés, commentés, README).
- **Instructions** : les règles de code sont dans [`INSTRUCTIONS_IA.md`](INSTRUCTIONS_IA.md),
  à redonner à l'IA pour toute modification.
- **Vérification** : l'architecture a été validée avant d'écrire le code. Les API ont ensuite été vérifiées dans
  le code source des librairies plutôt que de mémoire (c'est ainsi que les pièges de ml5 ont été trouvés),
  puis l'app a été testée dans un navigateur automatisé (mode test, puis chaîne IA complète avec un modèle factice).
