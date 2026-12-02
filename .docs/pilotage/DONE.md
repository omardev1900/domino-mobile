# Taches terminees

### 2026-12-02

- [x] Partager un cache quotidien du statut Premium sur mobile, le mettre à jour après activation et actualiser depuis le retour de paiement sur le site.

- [x] Confirmer l’accès Premium auprès du serveur avant les publicités automatiques et réserver l’alerte de solde faible aux comptes gratuits.

- [x] Publier les règles Firestore du tchat rapide sur `domino-martinique-v1` et générer l’APK signé Android 2.5.7 (code 46). Signature, alignement et version vérifiés.

- [x] Corriger la transmission du premier message de tchat rapide dans les salles coordonnées et afficher un retour si l’envoi est refusé.

- [x] Déployer les cinq Cloud Functions du correctif multijoueur sur `domino-martinique-v1` et générer en local l’APK signé Android 2.5.6 (code 45). Signature, alignement et version vérifiés.

- [x] Protéger le dernier joueur connecté lors des pauses publicitaires et du nettoyage des salles. La partie reprend avec ses mises et ses places lorsque les joueurs présents ont terminé leur pub.

- [x] Multijoueur gratuit — supprimer les déclenchements locaux concurrents entre manches, précharger les interstitielles et resynchroniser la table après fermeture.

- [x] Publication de la version Android 2.5.5 sur Google Play confirmée. Elle inclut la modération du lobby (`PREMIUM-LOBBY-MODERATION-01`) et le correctif du lancement automatique (`BUG-MULTI-START-01`).

- [x] [Trello #14](https://trello.com/c/tWSa407M) Installation de la 2.5.5 depuis Google Play et crédit du cadeau de bienvenue validés en production.

- [x] Déploiement des statistiques admin, dont la vue « 24 h », confirmé.

### 2026-11-26

- [x] Enregistrer la fin des parties multijoueur côté serveur pour alimenter l’onglet « 24 h » des statistiques admin.

- [x] Générer localement l’APK Android signé 2.5.5 (code 44) pour partage direct. Signature, alignement et métadonnées vérifiés.

- [x] `REPLAY-CAPTURE-PREMIUM-01` Réserver la capture au solo Premium et aux matchs multijoueurs avec au moins un participant Premium au démarrage. Masquer l’accès au replay dans les résultats des matchs sans capture. Règles Firestore et sept Cloud Functions déployées sur `domino-martinique-v1`.

- [x] Enregistrer la présence dans la même transaction que l’arrivée en table et afficher la connexion en attente du premier signal. Conserver la jointure lorsque les règles Firestore précédentes exigent un signal séparé.

- [x] Afficher l’offre d’essai Premium sur l’accueil mobile uniquement lorsque le compte est éligible.

- [x] Afficher les articles publics pendant la vérification Premium et actualiser l’inventaire et le solde après un achat payé sans relire la boutique. Regrouper les lectures Firestore de la transaction. Tests locaux passés, mesure en production à faire après déploiement.

- [x] Déployer les fonctions de gestion des places et de lancement du lobby ainsi que les règles Firestore du commit `7cae53c` en production. Publication vérifiée sur `domino-martinique-v1`. Tests du lobby validés.

- [x] Corriger l’erreur 400 sur les avatars dont l’identifiant contient des espaces, une apostrophe ou des accents. Garder la compatibilité avec les anciennes versions et retirer les lectures redondantes avant l’appel d’achat mobile.

- [x] Remplacer le libellé « Acheter » par une icône de caddie dans la boutique mobile. Garder le prix visible et annoncer le nom de l’article avec un lecteur d’écran.

- [x] Centrer le bouton de démarrage dans le lobby et proposer aux invités une sortie par icône avec confirmation dans le bloc TABLE. Réduire le bloc de partage et placer l’exclusion en rouge en bas de la fiche de l’invité. Placer la libération de place en orange en bas de la fiche, avec confirmation. Afficher la progression sur la fiche dès la confirmation d’une exclusion.

- [x] `PREMIUM-LOBBY-MODERATION-01` Permettre au créateur Premium d’exclure un invité avant le démarrage. La fonction vérifie le droit Premium et les règles Firestore protègent les places des nouvelles tables.

- [x] `BUG-MULTI-START-01` Rétablir le lancement automatique après une reconnexion et gérer les départs du lobby dans une transaction, avec transfert d’hôte et remplacement d’un joueur absent.

### 2026-11-22

- [x] [Trello #14](https://trello.com/c/tWSa407M) Créditer le cadeau de bienvenue côté serveur à la première connexion et garder l’accueil utilisable pendant le crédit ou après une erreur. `creditCoins` est en production. Vérification de 52 comptes créés depuis le 16 novembre et régularisation de 33 profils sans solde ni historique. Un reçu de 300 pièces a été vérifié pour chacun. Le bundle Android signé a été généré localement.

### 2026-11-19

- [x] [Trello #138](https://trello.com/c/VxNmEWH0) Corriger la boucle de publicité et de résumé en fin de partie solo. Correctif vérifié sur Android en préproduction.
- [x] [Trello #14](https://trello.com/c/tWSa407M) Corriger la régression du cadeau de bienvenue. Le solde initial est crédité une seule fois en préproduction.
- [x] Préserver la réserve de 100 pièces des abonnés Premium en solo et en multijoueur. Cloud Functions déployées en production.

### 2026-11-18

- [x] `UI-COMMUNITY-WHATSAPP-01` Ajouter sur la Homepage mobile un bouton
  « Rejoindre la communauté » ouvrant le groupe WhatsApp officiel.

- [x] `UI-PUBLIC-COMMUNITY-01` Ajouter dans l’onglet « Publiques » un bouton
  « Trouver des joueurs » ouvrant le groupe WhatsApp officiel.

### 2026-11-09

- [x] Clarifier le message de remplacement lorsque les deux replays sont sauvegardés.

- [x] `PREMIUM-LOAD-01` Ne plus bloquer la page Premium sur le rôle administrateur ; limiter l’attente du statut et permettre de réessayer en cas d’erreur.

- [x] `REPLAY-CAPACITY-02` Porter la capacité incluse à deux replays, sans offre d’emplacements supplémentaires ; préserver les sauvegardes existantes.

### 2026-11-04

- [x] `INFO-CAMPAIGNS-PREMIUM` Ajouter la page Premium comme emplacement de campagne, avec ciblage des comptes gratuits.

- Présentation du replay Premium aux joueurs gratuits en fin de match, avec prix en coins et accès adapté à l’essai.

### 2026-11-04

- [x] `DEV-HAND-ONE-01` Ajouter le choix d’un domino en main pour les distributions de développement, en conservant le défaut à trois.

### 2026-11-03

- [x] `LEAGUE-COINS-01` Corriger le bonus mensuel de Ligue des Cochons : un ancien cadre ne bloque plus les coins au franchissement du palier. Tests mobile et serveur réussis ; fonctions de récompense déployées le 03/11/2026.

- Page Premium : cartes réservées aux abonnés et carrousel des avantages illustré pour les autres joueurs.

- Écran Premium : attendre la vérification du statut avant d’afficher l’offre ou les avantages, avec possibilité de réessayer en cas d’erreur.

- Notes de version 2.4.0 consultables depuis l’écran de lancement, la fenêtre du logo et l’aide.

- Prix du replay porté à 2 000 coins dans le code mobile et serveur ; confirmation explicite du prix avant tout nouveau débit.

- Fenêtre Premium : cartes d’accès aux replays, à l’atelier des skins et à l’entraînement avancé, disposées sur une rangée et adaptées au statut Premium.

- Replay : confirmation avant de quitter, icônes de sauvegarde et de sortie réunies, mains adverses masquées à l’ouverture.

- [x] `REPLAY-01-HIDE-HANDS` Ajouter une commande permettant de masquer ou afficher les dominos adverses pendant la lecture.

- [x] `REPLAY-01-VISUAL` Harmoniser le fond du replay avec la table, améliorer les mains adverses, ajouter une progression et mettre en évidence les actions et joueurs concernés.

- [x] `REPLAY-01-ENTRY-POSITION` Déplacer l’entrée du replay au centre de l’en-tête des résultats, avec sa confirmation tarifaire inchangée.

- [x] `REPLAY-01-BALANCE` Corriger le blocage provoqué par la comparaison avec une ancienne copie locale du solde : attendre le traitement du match, lire le serveur puis actualiser uniquement le cache local. Échec réel toujours bloquant ; nouvelle tentative de lecture sans rejouer la récompense. 21 tests ciblés réussis.

- [x] `REPLAY-01` Phase 1 déployée sur domino-martinique-v1 : replay de fin de match Premium solo/multi, confirmation 1 000 coins par ouverture, synchronisation du solde, débit idempotent et capture serveur multi. Fonctions chargeCurrentReplay/openMultiplayerReplay créées, submitGameAction/coordinateActiveGameTurnsV2/coordinateTerminalGamePhasesV2 actualisées, règles Firestore publiées. Fonctions ACTIVE et appels anonymes refusés. Tests : 598 mobiles, 78 serveur, 21 émulateur ; tests ciblés complémentaires réussis. Parcours authentifié sur appareil non vérifié (aucun appareil connecté) ; TypeScript mobile global conserve des erreurs antérieures.

### 2026-11-02

- [x] `DEV-SOLO-HAND-01` Option de distribution solo de développement pour tous les joueurs ou seulement le joueur humain.

- [x] `INFO-CAMPAIGNS-01` Campagnes popup administrables, ciblage et programmation, affichage à l’accueil et en boutique.

### 2026-10-23

- [x] `PERF-SCREENS-01` Lenteurs Boutique, Premium, Creators, Ma Ligue et
  classements diagnostiquees sur APK release instrumentee. Lectures `users/{uid}`
  mutualisees (une seule lecture au cold start), synchronisations Home
  dedupliquees, lectures Premium concurrentes fusionnees, compteur de run
  Boutique corrige. Classement global migre vers la projection
  `users_global_stats` (backfill 879/879, `legacyFallback=false`) : 40,4 Ko au
  lieu d'environ 2 Mo pour 100 joueurs. Functions, Rules et index deployes.

### 2026-10-22

- [x] `UI-DAILY-GIFT-01` Cadeau quotidien crédité automatiquement avant
  l'affichage d'une popup informative statique, sans publicité ni animation de
  récupération, avec rappel du prochain cadeau dans 24 heures.

- [x] `BUG-SOLO-BOUDE-FREEZE` Resolution d'une partie bloquee rendue observable
  et recuperable : le dispatch renvoie desormais un resultat explicite (applique,
  ignore ou echoue), le solo enchaine trois tentatives (3s, 1s puis 3s) avant
  d'afficher un panneau Reessayer / Quitter, et la sortie conserve la sauvegarde
  locale au lieu de supprimer la partie.

### 2026-10-21

- [x] `UI-CREATORS-WARDROBE-02` Onglets Boutique ordonnes Premium, Creators,
  Avatars puis autres categories ; corbeille retiree des creations dans le
  vestiaire et suppression definitive ajoutee au Skin Creator pour liberer un
  emplacement.

- [x] `UI-CREATORS-WARDROBE-01` Ateliers renommes Skin Creator et Avatar
  Creator ; les creations sont listees comme skins individuels sans exposer la
  carte Creator en partie, et les cosmetiques non systeme peuvent etre
  supprimes du vestiaire avec confirmation et fallback automatique.

- [x] `UI-PREMIUM-WORKSHOP-01` Atelier Premium refait pour le mode paysage :
  actions et palette tactile directe à gauche, aperçu de partie permanent à
  droite, couleurs libres par HSV/hexadécimal et enregistrement fixe.

### 2026-10-20

- [x] `PREMIUM-STORE-02` Deux variantes Premium à palettes colorées par valeur
  ajoutées (Terre Ambrée et Jardin Nocturne), avec aperçu agrandi. Version APK
  2.1.1 / versionCode 31 préparée.

### 2026-10-19

- [x] `PREMIUM-ACCESS-02` Boutique Premium reservee aux membres actifs ; a
  l'expiration d'un essai, les cosmetiques actifs sont retires sans effacer
  leur propriete, l'avatar de profil est reinitialise et une popup dirige vers
  l'activation d'un code. Le changement de skin pendant une partie est reserve
  aux membres Premium. Les codes sont emis avec une date limite d'activation et
  une duree de 7, 14 ou 30 jours ; la mise a jour d'avatar est instantanee dans
  l'accueil, le menu et une partie ouverte.

- [x] `PREMIUM-STORE-01` Carte Trello « Boutique Premium : enrichir les offres »
  livree : trois skins et trois avatars Premium cosmetiques ajoutes, sans
  avantage de jeu. Les avatars locaux optimises pesent 244 Ko au total.

- [x] `UI-MULTI-END-FLOW-01` Carte Trello « Bug affichage fin de round »
  livree : annonces animees pour Chiré, Cochon, egalite, partie bloquee,
  round, manche et match, avec un ecran local de previsualisation.

### 2026-10-12

- [x] `ECON-MIN-COINS-01` Carte Trello « Min de coins » livree : reserve de
  100 coins appliquee aux mises, proposition Android a 200 coins ou moins vers
  la video recompensee de la boutique, et bouton boutique renomme « Voir ».

### 2026-10-11

- [x] `UI-ROUND-WINNER-VFX-01` Animation de victoire de round enrichie avec
  etincelle de depart, halo pendant le trajet, avatar agrandi et eclat a
  l'arrivee. Recette visuelle validee sans impact sur le moteur de jeu.

- [x] `UI-ROUND-END-01` Fin de round et de match rendue lisible : dernier
  domino conserve une seconde avant l'annonce, vainqueur de round anime depuis
  sa position vers le centre, resultats prolonges et publicite differee. APK
  Android 2.0.13 recettee et validee.

- [x] `AUDIO-REGRESSION-01` Lecture BGM et SFX restauree sur web et Android
  apres le report d'initialisation Safari, sans reintroduire l'erreur
  `expo-audio` en navigation privee. Recette validee.
- [x] `WEB-MULTI-JOIN-01` Jointure web multijoueur validee avec les erreurs
  Firebase rendues exploitables ; la recette utilisateur est validee.
- [x] `ADS-REWARD-01` Recompense de fin de match solo securisee : aucune
  publicite ni recompense sur le web, bypass mobile borne au `no-fill` AdMob,
  credit Firestore idempotent par match et recette Android validee.

- [x] `PRESENCE-05` Reconnexion client stabilisee : les signaux concurrents
  sont dedoublonnes, les changements reseau brefs sont absorbes par hysteresis
  et le voile reseau bloquant est remplace par une banniere non bloquante.
  Tests de hooks, build APK release et recette Android telephone + emulateur
  valides.

### 2026-10-11

- [x] `PRESENCE-04` Autorite serveur de presence livree : les Functions
  decident atomiquement les transitions `HUMAN`/`DISCONNECTED`, les regles
  Firestore des salles coordonnees refusent les mutations client du jeu et les
  regles RTDB limitent chaque presence a son proprietaire. Deploiement Firebase
  effectue, Google Sign-In release valide et recette Android reelle validee sur
  telephone + emulateur + bot, avec coupure puis retour reseau.

### 2026-10-10

- [x] `PRESENCE-03` Heartbeats Firestore ecrits en `serverTimestamp()` et
  expires sur l'heure serveur RTDB, avec grace initiale, revalidation
  transactionnelle et retry borne journalise. Validation unitaire, emulateur
  Firestore et export Android reussis.
- [x] `PRESENCE-02` Presence RTDB rendue independante par connexion : chaque
  `onDisconnect` ne supprime que son propre noeud et une connexion restante
  garde le joueur en ligne. Lecture compatible avec le format historique,
  course ancienne/nouvelle connexion et reconnexion couvertes par tests.
- [x] `ANDROID-LOCAL-DEV-01` Environnement Android local retabli : client de
  developpement Expo ajoute, `runtimeVersion` explicite, wrapper Gradle
  executable, signature debug independante de la cle de production et
  publicites Google neutralisees dans les builds de developpement.
- [x] `TOOLING-FIREBASE-01` Firebase CLI installee sous Node.js 22 et
  configuration locale rendue compatible avec Metro : Firestore Emulator
  utilise le port 8082 et le test d'integration lit l'adresse fournie par la
  CLI. Une `.nvmrc` fixe Node.js 22 pour le depot.
- [x] `PRESENCE-01` Transitions de presence multijoueur instrumentees avec des
  traces correlees et pseudonymisees, horloge serveur estimee, AppState,
  heartbeat, RTDB et decisions du coordinateur. La course d'un ancien
  `onDisconnect` ecrasant une session recente est reproduite et documentee.

### 2026-07-24

- [x] `RELEASE-2.0.2` Version applicative alignee sur `2.0.2` et
  `versionCode` Android incremente de 16 a 17 pour Google Play.
- [x] `BUILD-ANDROID-01` Integration Sentry obsolete retiree du runtime,
  d'Expo, de Metro et de Gradle. Generation locale `bundleRelease` validee
  avec un AAB signe (`c11b521`).

### 2026-07-23

- [x] `MULTI-COORD-03` Abandon et nettoyage de salle rendus atomiques afin
  d'eviter les salles fantomes et les erreurs `signalPlayerOffline` apres une
  sortie (`30e3aef`).
- [x] `WEB-VERCEL-01` Cloture sans deploiement Vercel : la cible retenue est
  desormais Firebase Hosting, avec export Expo dans `mobile/dist`. Le CI/CD
  GitHub est reporte dans `WEB-FIREBASE-CI-01`.
- [x] Controle plein ecran web maintenu a cote du bouton des options pendant
  une partie (`c0bc0b7`).
- [x] Resultat de round rendu plus lisible avant la transition automatique,
  avec consultation des dominos adverses (`b0e156e`).
- [x] `MULTI-COORD-06` Fins de round, manche et match retablies avec
  `coordinateTerminalGamePhasesV2`, reprise idempotente des salles figees et
  validation multijoueur reelle sans nouveau blocage.
- [x] `MULTI-COORD-05` Tours automatiques multijoueur retablis avec
  `coordinateActiveGameTurnsV2`, trigger Firestore Gen2 actif en production et
  valide par une partie reelle commencant par un bot.
- [x] `MULTI-COORD-04` Premier domino multijoueur debloque : la commande omet
  desormais `side` quand aucun cote n'est defini, au lieu de transmettre `null`
  au schema serveur.
- [x] `MULTI-COORD-02` Quota Firestore partage par UID ajoute aux deux callables
  publiques : `submitGameAction` limite a 6/s et 90/min, `requestRematch` a
  2/s et 10/min.
- [x] `MULTI-COORD-01` Invocation HTTP retablie uniquement pour
  `submitGameAction` et `requestRematch` : binding IAM
  `roles/cloudfunctions.invoker -> allUsers`, CORS local valide et rejet 401
  sans Firebase Auth.
- [x] Coordinateur Firebase autoritaire multijoueur livre en cinq etapes :
  transitions terminales, tours automatiques, validation des actions humaines,
  finalisation atomique et retrait de l'autorite en jeu de l'hote.
- [x] Campagne generale executee : 449 tests mobile, 29 tests Functions,
  emulation Firebase, regles Firestore, lint et export web.
- [x] Snapshot `MANCHE_END` corrige dans un commit independant (`be08bbe`).
# Taches terminees

### 2026-11-09

- [x] `REPLAY-CAPACITY-02` Porter la capacité incluse à deux replays, sans offre d’emplacements supplémentaires ; préserver les sauvegardes existantes.

### 2026-10-23

- [x] `ADMIN-PLAYER-PLATFORMS-01` Les plateformes Android, iOS et Web utilisees
  par chaque joueur sont enregistrees au plus une fois par jour et exposees a
  l'administration avec la derniere plateforme connue.

### 2026-10-11

- [x] `PRESENCE-06` Recette multijoueur terminee sur trois clients (telephone
  Android et deux emulateurs), avec connexion, coupure puis reprise reseau et
  validation de la sortie de table.
- [x] `PRESENCE-07` Reprise automatique de la presence multijoueur apres un
  retour reseau confirme et stabilisation du recalcul du plateau Android.
- [x] `MULTI-SURRENDER-01` Abandon atomique depuis la table et la popup de
  reprise, avec statut visible « A abandonné ».
- [x] `MULTI-LOBBY-02` Annuaire public fiable et jointure atomique bloquant les
  tables deja completes avant la distribution.
