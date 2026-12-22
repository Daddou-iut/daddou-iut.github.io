# Écho — TD5 (R506 · IA)

**L'assistant qui regarde pour toi, piloté avec la main.**

Écho est un assistant pour personnes aveugles ou malvoyantes, sur téléphone (ou PC avec webcam). Il :
- **décrit ce qu'il y a devant** (« Devant toi : une chaise en face, à environ 2 mètres ; deux personnes à gauche ») ;
- **dit la couleur** d'un vêtement ou d'un objet (« C'est plutôt bleu foncé ») ;
- **lit le texte** d'une affiche, d'une boîte, d'une porte ;
- **donne l'heure** et la date ;
- **prévient des obstacles** par des **bips graves et doux**, de plus en plus rapprochés quand on s'approche, venant du côté de l'obstacle.

On le commande avec des **gestes de la main devant la caméra**, sans chercher de bouton sur l'écran.
Tout est dit à voix haute.

---

## Sommaire

1. [Mise en route](#1-mise-en-route)
2. [Comment on s'en sert](#2-comment-on-sen-sert)
3. [Les sons](#3-les-sons)
4. [Architecture](#4-architecture)
5. [L'IA utilisée](#5-lia-utilisée)
6. [Choix techniques](#6-choix-techniques)
7. [Accessibilité](#7-accessibilité)
8. [Tests](#8-tests)
9. [Limites](#9-limites)

---

## 1. Mise en route

- **Téléphone** (usage normal) : ouvrir la page via GitHub Pages, car la caméra exige HTTPS. Appuyer
  sur **Commencer** et autoriser la caméra.
- **PC** (démo) : à la racine du dépôt, `python3 -m http.server`, puis `http://localhost:8000/TD5/`.
  La webcam sert alors à tout : gestes et regard.
- Monter le son. Un casque est conseillé : les bips viennent du côté de l'obstacle.

Sans caméra, ou si l'IA ne se charge pas, tout reste utilisable **au clavier** ou avec les **boutons**.
L'application le dit à voix haute.

Options d'adresse pour les tests : `?debug` expose `window.echo`, et `?debug&sans-ia` démarre sans IA.

## 2. Comment on s'en sert

### Deux caméras, deux rôles

| Caméra | Ce qu'elle fait |
|---|---|
| 🤳 **Caméra de l'écran** (avant) | elle voit ta main : tu choisis dans le **menu vocal** |
| 📷 **Caméra arrière** | elle regarde devant toi : description, couleur, texte, **bips d'obstacle** |

Un navigateur ne peut pas filmer avec les deux caméras **en même temps** (impossible sur iPhone, rare
sur Android). On passe donc de l'une à l'autre :
- **✌️ V** devant la caméra (l'IA voit aussi la main devant la caméra arrière) ;
- ou **double-tape n'importe où** sur l'image (pas de bouton à trouver) ;
- ou automatiquement : valider « devant moi », « couleur » ou « texte » passe sur la caméra arrière.

### Les gestes

| Geste | Action | Clavier |
|---|---|---|
| 👋 Balayer la main vers la **droite** | option suivante | <kbd>→</kbd> |
| 👋 Balayer la main vers la **gauche** | option précédente | <kbd>←</kbd> |
| 👍 Pouce levé | valider | <kbd>Entrée</kbd> |
| ✊ Poing fermé | stop : la voix se tait, l'action en cours est annulée | <kbd>S</kbd> / <kbd>Échap</kbd> |
| ☝️ Index levé | répéter la dernière phrase | <kbd>R</kbd> |
| ✌️ V | retourner la caméra | <kbd>C</kbd> |
| 🤟 « Je t'aime » | aide | <kbd>H</kbd> |

**Balayer** : on part avec la main **au milieu** de l'image, puis on la déplace franchement sur le
côté. Le retour au milieu ne compte pas, sinon chaque « suivant » serait suivi d'un « précédent ».
Une main qui apparaît directement sur le côté ne compte pas non plus.
**Gestes fixes** : il faut les tenir un instant (0,4 à 0,7 s). Ils ne se déclenchent qu'une fois.

> Pourquoi le **poing** pour « stop » et pas la main ouverte ? Parce qu'on balaie avec la main
> ouverte : elle passe forcément par le milieu, et couperait la voix au moment où elle annonce l'option.

### Le menu vocal

1. **Qu'est-ce qu'il y a devant moi ?** L'IA regarde au moins 1,3 s (et au moins 3 analyses), puis
   décrit les objets avec leur côté et leur distance approximative. Pendant ce temps, pas d'alerte
   vocale qui couperait la réponse : les bips suffisent.
2. **De quelle couleur est-ce ?** Couleur dominante du carré central. On approche l'objet de la caméra.
3. **Lis-moi le texte.** Photo, puis lecture (quelques secondes ; un tic-tac léger indique que ça travaille).
4. **Quelle heure est-il ?**
5. **Bips d'obstacle : activés / désactivés.**

## 3. Les sons

| Son | Signification |
|---|---|
| **Bips graves** (220 Hz, attaque adoucie) | un obstacle à moins de 3 m (caméra arrière). **1 bip/s à 3 m, ~6/s à 1 m.** Ils viennent de son côté. |
| **Son grave continu** | obstacle à moins de 70 cm : **stop**. |
| Voix + vibration | obstacle à moins de 1,2 m : « Attention, une chaise juste devant toi. » |
| « Toc » à gauche ou à droite | on a changé d'option (dans le sens du balayage) |
| Deux notes qui montent | validé |
| Souffle | la caméra se retourne |
| Deux notes douces | la main entre dans le champ (qui montent) ou en sort (qui descendent) |
| Tic-tac léger | lecture du texte en cours |
| Deux notes graves | quelque chose n'a pas marché (la voix explique quoi) |

Les bips sont **graves exprès** : un bip aigu répété pendant qu'on marche devient vite agressif. Une
harmonique à 440 Hz les garde audibles sur le petit haut-parleur d'un téléphone, qui rend mal les graves.

## 4. Architecture

```
TD5/
├── index.html          2 écrans (accueil, assistant) ; aucune librairie chargée d'office
├── style.css           mobile en portrait d'abord, contrasté, cibles tactiles ≥ 48 px
└── js/
    ├── main.js         chef d'orchestre : menu, actions, bascule de caméra, boucle (SEUL module qui relie les autres)
    ├── objets.js       LE CONTENU : les 80 objets reconnus, en français (genre, pluriel, hauteur typique)
    ├── camera.js       ouvrir / basculer avant ↔ arrière, une seule caméra (PC), capture d'image
    ├── ia.js           MediaPipe : reconnaissance de gestes + détection d'objets (une analyse par image)
    ├── gestes.js       main → commandes (balayer, valider, stop, répéter, caméra, aide)
    ├── scene.js        objets → côté, distance, obstacle principal, suivi, phrases (fonctions pures)
    ├── couleur.js      couleur dominante du carré central (fonctions pures)
    ├── lecture.js      Tesseract.js : lecture du texte (chargé à la première lecture)
    ├── sons.js         bips d'obstacle en son 3D, sons d'interface (Web Audio, tout synthétisé)
    ├── voix.js         synthèse vocale : file, priorités, miroir aria-live
    └── vue.js          pour les personnes voyantes : cadres des objets, main, bandes du balayage
```

## 5. L'IA utilisée

| Tâche | Modèle | Taille | Où |
|---|---|---|---|
| Gestes de la main | MediaPipe **Gesture Recognizer** (21 points de la main + 8 gestes) | ~8 Mo | `ia.js` |
| Objets | MediaPipe **Object Detector**, EfficientDet-Lite0, entraîné sur COCO (80 sortes d'objets) | ~7 Mo | `ia.js` |
| Texte | **Tesseract.js** 6.0.1 (réseau LSTM), modèle français | ~5 Mo | `lecture.js` |
| Couleur | pas d'IA : statistiques sur les pixels (teinte, saturation, luminosité) | — | `couleur.js` |

- Versions **figées** : `@mediapipe/tasks-vision@1.3.0`, `tesseract.js@6.0.1`. L'API a été vérifiée
  dans les sources de ces versions.
- Tout tourne **dans le navigateur** (WebAssembly, carte graphique). **Aucune image ne quitte
  l'appareil.** Seuls le code et les modèles sont téléchargés.
- **Distance d'un obstacle** : modèle du sténopé. `distance ≈ hauteur réelle × focale / hauteur dans
  l'image`, avec une hauteur typique par objet (`objets.js` : chaise 0,9 m, personne 1,7 m…) et un
  champ de vision supposé de 65° sur le grand côté. Un objet coupé par le bord de l'image est rapproché
  de 20 % : il est plus grand qu'on ne le voit, donc plus près. C'est le bon sens d'erreur pour une alerte.
- **Côté** : angle du centre de l'objet. « En face » = à moins de 12° de l'axe, soit à peu près la
  largeur d'un corps à 1,5 m.
- **Obstacle principal** : le plus proche, pondéré par l'écart à l'axe de marche. Il est **suivi dans le
  temps** (lissage, et persistance d'au moins 0,7 s si l'IA le rate une image, plus longue sur un
  appareil lent) pour que les bips ne « clignotent » pas.
- **Description fiable** : on regarde au moins 1,3 s et 3 analyses (8 s au plus, avec un tic-tac si
  ça dure). Pour chaque sorte d'objet et chaque côté, on garde le plus grand nombre vu sur *une*
  image : la même chaise vue 6 fois compte pour une. Un objet vu sur une seule image est ignoré,
  c'est probablement une erreur. Les objets décrits ne déclenchent pas d'alerte vocale juste après.

## 6. Choix techniques

- **Pas de build, pas de npm** : HTML + CSS + modules ES. MediaPipe et Tesseract sont chargés à la
  demande (`import()` dynamique). La page s'ouvre donc tout de suite, et un échec de réseau n'empêche
  pas le clavier de marcher.
- **Une seule analyse IA par image** (main OU objets, celle qui attend depuis le plus longtemps) : une
  analyse bloque la page. Intervalle minimal de 66 ms pour la main et 140 ms pour les objets, élargi
  automatiquement (1,5 × la durée d'une analyse) sur une machine lente.
- **Appareil lent** : tout ce qui dépend du temps s'adapte à la vitesse mesurée de l'IA. La
  tolérance « main perdue » suit l'écart réel entre deux analyses de la main (avec la caméra
  arrière, une détection d'objets s'intercale), sinon un geste tenu (✌️, 👍) serait oublié en route.
  Même principe pour la persistance d'un obstacle et la durée de « devant moi ».
- **Bascule de caméra** : on ferme la caméra avant d'ouvrir l'autre (obligatoire sur iPhone). Si on
  demande l'arrière et qu'on obtient l'avant, l'appareil n'a qu'une caméra et elle sert à tout.
- **Une seule webcam (PC)** : la personne qui remplit l'image est l'utilisateur lui-même. Elle est
  ignorée, sinon on lui dirait qu'il y a quelqu'un devant lui.
- **Annulation** : « stop » change un jeton. Une action longue (lecture) qui voit le jeton changer se tait.
- **Page cachée** : son suspendu, voix coupée, **caméra fermée** (batterie et vie privée). Tout se
  rouvre au retour.

## 7. Accessibilité

- Accueil : un énorme bouton qui a le focus. Entrée, ou un toucher au milieu de l'écran, suffit.
- Tout passe par la **voix** et le **son**. L'écran n'est qu'un complément pour les accompagnants.
- Chaque message est recopié dans une zone `aria-live`. La voix intégrée peut être coupée pour garder
  NVDA, VoiceOver ou TalkBack. L'écran principal est un `role="application"`, pour que les flèches et
  les lettres arrivent à l'application.
- Débit de la voix réglable, gardé dans le navigateur.
- La voix n'a **pas d'arriéré** : un message qui attend est remplacé par le suivant. Les réponses aux
  gestes et les alertes coupent la parole.
- Contraste élevé, texte en `rem`, focus visible, cibles ≥ 48 px, vibrations (Android) pour les alertes.

## 8. Tests

- **Tests unitaires (Node, 27 vérifications)** :
  - distance et côté des objets, miroir, filtre « une seule webcam » ;
  - choix de l'obstacle principal, lissage et persistance du suivi ;
  - phrases (pluriels, regroupement sur plusieurs images) ;
  - 12 couleurs.
- **Navigateur (Chrome sans écran + Playwright)**, avec un **faux téléphone à deux caméras** :
  - caméra avant : les photos de test officielles de MediaPipe (pouce levé, V…) ;
  - caméra arrière : des chiens et des chats, une personne en gros plan, une couleur unie, une pancarte.

  On vérifie :
  - le balayage, et que le retour au centre ne fait rien ;
  - 👍 → bascule et description (« Devant toi : deux chiens en face, tout près. ») ;
  - la personne proche → bips et « Attention, une personne juste devant toi. » ;
  - ✌️ devant la caméra arrière → retour sur la caméra de l'écran ;
  - la couleur, le double-tape, la lecture du texte (« SORTIE DE SECOURS »), l'heure, les bips
    marche/arrêt, l'aide et la mise en page mobile.

  Zéro erreur JavaScript. Chrome lancé **sans WebGL** : la panne de l'IA est annoncée et les boutons
  restent utilisables.
- **Pas testé automatiquement** : le rendu sonore réel (à écouter), la voix et les caméras d'un vrai
  téléphone.

## 9. Limites

- Le détecteur **ne connaît ni les murs, ni les portes, ni les marches, ni les poteaux** : ils ne sont
  pas dans les 80 objets de COCO. **Écho ne remplace pas la canne blanche ou le chien guide** : c'est
  un complément. Une IA de profondeur (« depth estimation ») permettrait de détecter les murs, mais
  elle est bien plus lourde et lente sur téléphone.
- La distance est approximative (±15 à 30 %). Elle suppose une taille typique (un enfant paraîtra
  plus loin qu'il n'est).
- La couleur dépend de l'éclairage (une ampoule jaune « réchauffe » tout).
- La lecture marche bien sur du texte imprimé assez gros et éclairé. Pas sur l'écriture à la main.
- MediaPipe a besoin de **WebGL**, même quand il calcule sur le processeur. Sur un navigateur où WebGL
  est bloqué, l'IA se charge mais chaque analyse échoue. Après 10 échecs de suite, Écho le dit à voix
  haute et propose les boutons et le clavier. La couleur, le texte et l'heure ne dépendent pas de MediaPipe.
