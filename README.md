# Partition Studio

Éditeur de partitions musicales en PWA, inspiré de Flat.io et MuseScore.
React + TypeScript + Vite, Tailwind, [AlphaTab](https://alphatab.net) (gravure + synthé SoundFont), Web MIDI.

## Démarrage

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # tests unitaires (Vitest)
npm run build        # typecheck + build de production dans dist/
npm run preview      # sert dist/ sur http://localhost:4173 (PWA/hors-ligne testable ici)
```

Prérequis : Node 20+.

## Déploiement

### GitHub
```bash
git init && git add . && git commit -m "Partition Studio"
git branch -M main
git remote add origin https://github.com/<vous>/partition-studio.git
git push -u origin main
```

### Vercel
1. vercel.com → *Add New… → Project* → importer le dépôt GitHub.
2. Framework : **Vite** (détecté). Build : `npm run build`, sortie : `dist`.
3. *Deploy*. `vercel.json` gère la réécriture SPA, le non-cache de `sw.js` et le cache immuable des polices/SoundFont.

Ou en ligne de commande : `npx vercel --prod`.

L'app doit être servie en **HTTPS** (Vercel le fait) pour le service worker et Web MIDI.

## Fonctionnalités

- Multi-pistes / multi-instruments (~40 instruments : portées, tablature guitare/basse, percussions), clés, armures, métriques.
- Saisie souris (note fantôme), durées, points, triolets/n-olets, altérations, silences, liaisons, legato.
- Saisie au clavier MIDI (pas à pas, accords) et monitoring (Chrome/Edge/Opera uniquement).
- Navigation : segno, coda, fine, D.C., D.S., To Coda (respectés à la lecture).
- Changement de clé en cours de morceau (panneau Inspecteur).
- Deux voix par portée (Alt+1 / Alt+2), notes d'agrément (acciaccature, appoggiature), ornements, lignes d'octave (8va…), clés de sol 8va/8vb.
- Mise en page personnalisable (mesures par ligne, espacement, noms d'instruments, numéros de mesure, éléments affichés, format de page, marges).
- Export PDF : partition complète, toutes les parties (une par page) ou instrument par instrument.
- Nuances, articulations, tempo, reprises, volta, barres de mesure, accords, paroles.
- Lecture avec curseur synchronisé, boucle, métronome, décompte, vitesse, mixeur (volume/pan/solo/muet).
- Import : MusicXML (.xml/.musicxml/.mxl), MIDI, Guitar Pro, JSON. Export : MusicXML, MXL, MIDI, JSON, PDF, WAV, MP3.
- Transposition, annuler/rétablir illimité, sauvegarde automatique locale, thème sombre/clair, hors-ligne.

## Raccourcis principaux

| Touche | Action |
|---|---|
| A–G | note (hauteur la plus proche) |
| 1–7 | durée (1 = 64ᵉ … 5 = noire, 6 = blanche, 7 = ronde) ; Ctrl+3…7 = n-olet |
| `.` | pointer |
| R / 0 | silence |
| ↑ ↓ | hauteur ± demi-ton ; Ctrl+↑↓ octave |
| ← → | déplacer le curseur ; Maj pour étendre la sélection |
| T / S | liaison de prolongation / de phrasé |
| N / V | mode saisie / sélection |
| L / M | boucle sur la sélection / métronome |
| Alt+↑↓ | changer de portée |
| Alt+1 / Alt+2 | voix 1 / voix 2 |
| Échap | quitter le mode agrément |
| Espace | lecture / pause |
| Ctrl+Z / Ctrl+Y | annuler / rétablir |
| Ctrl+C / X / V | copier / couper / coller |
| Suppr | effacer |
| Alt+clic | positionner la lecture |

La liste complète est dans *Aide → Raccourcis* de l'application.

## Architecture

```
src/
  model/    modèle JSON propre (ScoreM), temps (960 ticks/noire), hauteurs, opérations pures
  engine/   buildScore (modèle → Score AlphaTab), host (rendu, lecture, export audio), geometry (hit-testing)
  store/    zustand + Immer patches (undo/redo illimité), autosave
  lib/      actions utilisateur, entrée MIDI, raccourcis
  io/       MusicXML/MXL, MIDI, JSON, import AlphaTab, encodeurs WAV/MP3
  components/  UI (barre d'outils, palette, transport, panneaux, dialogues)
tests/      Vitest (construction, opérations, aller-retour import/export, MIDI)
```

Le modèle est la source de vérité ; AlphaTab ne sert qu'au rendu et à la lecture. Chaque modification produit un nouveau `Score` AlphaTab.

## Limites connues

- Navigation : segno, coda, fine, D.C., D.S., To Coda (respectés à la lecture).
- Changement de clé en cours de morceau (panneau Inspecteur).
- Deux voix par portée au maximum.
- Import MIDI quantifié à la double croche, sans détection de triolets.
- ≈15 canaux mélodiques distincts en lecture (limite MIDI).
- Pas de transposition écrite pour instruments transpositeurs.
- Web MIDI : Chromium uniquement (Chrome, Edge, Opera) ; Firefox/Safari ne le supportent pas.
- **Licence AlphaTab** : la mention « ♪ alphaTab.net » affichée par le moteur ne doit pas être retirée.


## Import PDF / scan (OMR, dans le navigateur)
*Fichier → Importer un PDF / scan (OMR)…* : pdf.js affiche les pages, puis le moteur [homr](https://github.com/liebharc/homr) (ONNX Runtime Web, WebAssembly) reconnaît les portées et crée une piste à deux portées (clés de Sol et de Fa, instrument Piano par défaut), modifiable ensuite comme n'importe quelle partition. Rien n'est envoyé à un serveur.

- Les modèles (~100 Mo) sont téléchargés au **build** par `scripts/fetch-models.mjs` (releases de homr, empreinte vérifiée) dans `public/models` (ignoré par git), puis gardés dans le cache du navigateur au premier import.
- Reconnus : notes, silences, durées, triolets, liaisons de prolongation, armure, chiffrage, reprises simples. Non convertis : nuances, paroles, voltas, D.C./D.S., 2e voix. Partitions imprimées seulement ; toujours relire le résultat.
- **Licences** : homr est sous AGPL-3.0 et ses poids de modèle sous CC BY-SA 4.0. Ce projet embarquant du code porté de homr, le distribuer implique de le publier sous AGPL-3.0 (texte dans `LICENSE-AGPL-3.0.txt`) avec son code source accessible.

### Reconnaissance du texte (optionnelle)
Le dialogue d'import propose de reconnaître : titre / compositeur / arrangeur / copyright, tempo (♩ = 120, Allegro…), accords (Am, G7…), indications écrites et repères (rit., D.C., Fine, Coda, lettres de section). Les **paroles ne sont jamais reconnues** (le texte sous les portées est ignoré).
- PDF numérique : le texte est lu directement avec pdf.js. Scan ou photo : OCR [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0, français + anglais, ~4 Mo, téléchargé une fois).
- Les éléments sont rattachés aux mesures d'après leur position (barres de mesure détectées sur l'image) ; les accords sont placés au temps le plus proche, de façon approximative.
- Les fichiers de l'OCR et de pdf.js sont copiés dans `public/` au build (`ocr/`, `tessdata/`, `pdfjs/`, `ort/`, ignorés par git).

## Nommer les accords écrits
*Mesures → Nommer les accords de la sélection…* : sélectionne des mesures sur une portée (ex. main gauche) ; chaque groupe de notes (do-mi-sol) reçoit son nom (C, Am7, G7, C/E…), en notation anglo-saxonne ou française, par temps écrit, par pulsation (arpèges) ou par mesure. Options : inclure les autres portées, n'écrire que les changements, remplacer l'existant, quintes à vide, toute la portée. « Effacer les accords » retire ceux de la sélection. Un seul « Annuler » défait l'opération.

## Banque de sons personnelle (SoundFont)
*Fichier → Banque de sons (SoundFont)…* : choisis un fichier `.sf2` ou `.sf3` (General MIDI) sur ton ordinateur. Il remplace les sons de la lecture et reste mémorisé dans le navigateur (IndexedDB) : rien n'est envoyé en ligne, rien à mettre sur GitHub. « Revenir à la banque d'origine » rétablit les sons fournis.

## Mode lecture / entraînement
Bouton **▶ Mode lecture** (ou Alt+R) : la partition passe en grand, sans outils d'édition, avec le curseur de lecture. Touche une mesure pour y placer la lecture ; Espace = lecture/pause, Début = retour au début, +/− = zoom, Échap = quitter.
- **Parties** : n'afficher qu'une partie et rendre « muette » celle que tu joues toi-même.
- **Vitesse** de 25 % à 200 %, métronome, décompte, **boucle** sur des mesures, et **accélération progressive** (+5 % tous les N passages jusqu'à 100 %).
- **Plein écran**, écran maintenu allumé pendant la lecture (si le navigateur le permet), disposition en pages ou en ligne défilante.
