# Feuille de route des améliorations — Centmille

Liste issue de la revue complète du dépôt, découpée en 3 lots.

## Lot 1 — Correctifs & hygiène

- [x] **Carte *Miroir* (`src/game/Game.js`)** : sauvegarder `checkpointHistory` de l'attaquant avant sa chute (au lieu de `[attackerTo]`) pour que *Bouclier* / *Parachute* fonctionnent correctement, et déclencher les cascades via `applyCollisionChain`.
- [x] **Carte *L'Écho* (`src/game/Game.js`, `src/components/PlayerHand.jsx`)** : appliquer les contrôles et l'UI (Zone Rouge, `aspirateur`, cible obligatoire, case `refuseGage`, affichage « Copie : … ») à la carte effectivement copiée (`effectCardId`). Conserver le comportement no-op légal pour *Écho* de *Pickpocket* / *Téléporteur* sans cible éligible.
- [x] **Audio (`src/App.jsx`)** : router `playDowngradeSound()` via `soundPlayer.play('downgrade')` (respect du muet, fin des fuites `AudioContext`), jouer les sons des événements empilés dans `revealQueue` à leur affichage, jouer les `soundId` des événements non-révélables, et jouer la fanfare `victory` lors du passage à une victoire.
- [x] **Fin de partie & ouverture (`src/App.jsx`, `src/components/GameScreen.jsx`, `src/components/ScoreInput.jsx`)** : verrouiller `ScoreInput` et `PlayerHand` quand `winner` est défini ; calculer l'ouverture dans `ScoreInput` avec `openingScore` et `activeTurnModifiers` (ex. `300` avec *Doubleur*) ; appliquer la classe CSS `turn__select` (et `card-action-panel__select` dans `PlayerHand.jsx`).
- [x] **Joueurs homonymes (`src/game/Game.js`, `src/components/SetupScreen.jsx`)** : refuser les doublons (insensible à la casse/espaces) dans `Game` et `SetupScreen`, afficher un message d'erreur, et éviter les doublons lors de l'ajout après suppression d'un joueur intermédiaire.
- [x] **Biome sur les JSX (`biome.json`, `vitest.config.js`)** : inclure `src/**/*.jsx` dans `biome.json`, ajouter `@vitejs/plugin-react` dans `vitest.config.js`, et corriger les diagnostics.
- [x] **CI GitHub Pages (`.github/workflows/deploy-pages.yml`)** : exécuter `npm run check` et `npm test` avant `npm run build`.

## Lot 2 — Gameplay & UX de table

- [x] **Journal / toasts d'événements silencieux** : feedback visuel pour `tax-paid`, `bet-won`, `duel-resolved`, `pickpocket`, `teleporteur`, `troc`, `vampire-drain`, `bomb-passed`, `turn-skipped-frozen`.
- [x] **Aperçu du score effectif (dés physiques)** : afficher en direct le score après modificateurs (`Arrondi`, `Doubleur`, `Tout ou Rien`, `Contrat`) et signaler collision, palier ou victoire exacte.
- [x] **Raccourcis de saisie mobile** : boutons rapides (`+50`, `+100`, `+500`, `+1000`) dans `ScoreInput`.
- [x] **Indicateur de progression par joueur** : reste à marquer et repères de paliers (5k / 20k / 40k / 60k / 80k / Zone rouge) par colonne.
- [x] **Écran de fin de partie** : podium final, statistiques tirées de `snapshot.events`, boutons « Rejouer (mêmes joueurs) » et « Nouvelle partie ».
- [x] **Grimoire persistant entre les parties** : sauvegarder `discoveredIds` dans une clé `localStorage` dédiée et permettre d'ouvrir le Grimoire dès l'écran d'accueil.
- [x] **Confort sur `SetupScreen`** : mémoriser le dernier groupe de joueurs, bouton « Tirer au sort l'ordre », et aide-mémoire des règles / barème des dés.
- [x] **Erreurs métier en français** : traduire les messages `throw new Error(...)` de `Game.js` affichés dans l'interface francophone (en adaptant les tests correspondants).

## Lot 3 — Dés virtuels, PWA & fond technique

- [x] **Animation & sons de lancer (`DiceTray`, `sounds.js`)** : brève animation (respectant `prefers-reduced-motion`) et son synthétisé lors du lancer de dés.
- [x] **Grille 6 dés (`Sixième Sens`)** : adapter `grid-template-columns` dans `sheet.css` pour éviter un 6e dé orphelin sur une deuxième ligne.
- [x] **Cible de la Bombe en dés virtuels** : ajouter le sélecteur de destinataire dans `DiceTray.jsx`.
- [x] **Avertissement Malédiction dans `DiceTray.jsx`** : prévenir le joueur maudit avant validation si le cumul est `< 500` pts.
- [-] **Option « Garde manuelle des dés »** : non retenue (garde automatique conservée).
- [x] **Découper `Game.js`** : extraire `cardEffects.js`, `pendingInteractions.js`, `gameSnapshot.js`.
- [x] **Polices hors-ligne** : auto-héberger `Caveat` et `Kalam` (WOFF2 dans `public/`) pour conserver la typographie sans réseau.
- [x] **Source unique de version de cache SW** : supprimer la duplication `'centmille-v12'` entre `public/sw.js` et `src/main.jsx`, et proposer une bannière « Nouvelle version prête — Recharger ».
- [x] **APK hors git** : publier `centmille.apk` via les GitHub Releases plutôt que dans `public/`.
- [x] **Accessibilité des modales** : `role="dialog"`, `aria-modal="true"`, fermeture via `Escape` et restauration du focus dans `RevealModal` et `GrimoireModal` (ainsi que `RulesModal` et `EventLogModal`).
- [x] **Persistance partielle d'`undoStack`** : sauvegarder les derniers états d'annulation dans `localStorage` pour conserver *Annuler* après rechargement.
