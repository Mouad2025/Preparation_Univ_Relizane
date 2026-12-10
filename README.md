# Plateforme de préparation — Université de Relizane

Site statique pour consulter des cours, des annales et des vidéos de préparation aux examens et au concours de doctorat. Il fonctionne sans compte, serveur applicatif ni base de données.

Les parcours proposés sont Licence 1 (tronc commun Mathématiques + Informatique), Licence 2 (Systèmes informatiques), Licence 3 (Systèmes informatiques), Master 1 en Intelligence artificielle (IA) et Master 2 en Intelligence artificielle (IA). Chaque parcours comprend un Semestre 1 et un Semestre 2.

Les trois logos SVG du dossier `assets/images/` sont des redessins simplifiés des références fournies. Pour utiliser les fichiers officiels, remplacez-les en conservant les noms `logo-universite.svg`, `logo-dpt-info.svg` et `logo-fst.svg` (ou adaptez les chemins dans les pages HTML).

## Consulter le site

Ouvrez `index.html` dans un navigateur. Les visiteurs peuvent parcourir les rubriques depuis la navigation ou la page d'accueil.

Le sélecteur de langue est disponible dans l'en-tête : anglais par défaut, français et arabe avec affichage RTL. Le bouton d'accueil fait lire le message de bienvenue par la synthèse vocale du navigateur dans la langue sélectionnée.

## Gérer les ressources sur cet ordinateur

Node.js doit être installé sur l'ordinateur de l'administrateur. Dans un terminal ouvert à la racine du dossier du projet :

```powershell
node --version
node admin-server.js
```

Gardez ce terminal ouvert et visitez `http://127.0.0.1:4173/admin.html`. Sélectionnez le titre, la rubrique, le type (cours, TD, TP, examen ou vidéo), le niveau, le semestre (1 ou 2) et le fichier PDF, Word (`.doc` ou `.docx`) ou MP4, puis cliquez sur **Enregistrer la ressource**. Le serveur range le fichier et met automatiquement à jour le catalogue. Dans le tableau de bord, **Supprimer** retire l’entrée et son fichier après confirmation. Le serveur écoute uniquement sur l'ordinateur local et n'utilise aucune base de données. Arrêtez-le avec `Ctrl+C`.

L'accès admin demande une connexion. Identifiant initial : `Admin48Dz`; mot de passe initial : `@#Admin48Dz#@`. La session expire après huit heures et **Déconnexion** la termine immédiatement. Le mot de passe est conservé sous forme de hash salé dans le serveur; changez les identifiants avant toute exposition hors de l'ordinateur local.

Pour publier les nouveaux supports aux visiteurs, mettez à jour sur l'hébergement du site les fichiers du dossier `fichiers/` ainsi que `assets/js/catalogue.js`. N'hébergez pas `admin-server.js` comme service public.

## Dossiers

- `assets/css/` : styles du site
- `assets/js/` : affichage et catalogue des ressources
- `assets/images/` : marques visuelles de l'Université, du département et de la faculté
- `fichiers/matieres/` : cours et supports
- `fichiers/annales/` : sujets et annales
- `fichiers/videos/` : vidéos MP4

Le visiteur ne peut pas ouvrir l'administration : `admin.html` et ses opérations sont protégés par une session de connexion. Gardez le serveur lié à l'ordinateur local et remplacez les identifiants initiaux avant tout usage sur un réseau partagé.