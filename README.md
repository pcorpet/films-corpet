# Soirée cinéma en famille

Application web pour parcourir le catalogue familial et trouver un film qui convient aux personnes présentes. Le dépôt contient une PWA publique et le code d'une Web App Apps Script avec connexion Google. **Les données du classeur ne doivent jamais être ajoutées au dépôt public.**

## Démarrer en local

Ouvrir `index.html` avec un petit serveur statique depuis la racine du dépôt, par exemple `python3 -m http.server 8000`, puis aller sur `http://localhost:8000`. Pour le mode local sans Apps Script, vider `FILM_API_URL` dans `config.js` et placer un jeu de données dans `data/films.json` (ce fichier est ignoré par Git).

## Deux modes publiés

1. **PWA publique sur GitHub Pages** : [ouvrir la version installable](https://pcorpet.github.io/films-corpet/). Elle utilise l'ancien endpoint Apps Script anonyme configuré dans `config.js`, pour que le navigateur puisse charger le catalogue et fonctionner hors ligne après le premier chargement. Toute personne pouvant appeler cet endpoint peut obtenir les données renvoyées par la feuille.

2. **Web App Apps Script avec connexion Google** : [ouvrir la version protégée](https://script.google.com/macros/s/AKfycbxDvLP84Muu9USOK2tMRv-9JPnbfpCKmprKyLczCS00R6gN8yA4ZY8S9ZYzGikZMUY9xQ/exec). Elle lit la feuille avec les droits du compte connecté. Partager le Google Sheets uniquement avec les comptes autorisés et configurer le déploiement pour qu'il s'exécute comme l'utilisateur accédant. Vérifier que cet endpoint sert les fichiers actuels du dossier `apps-script/`.

Les deux versions sont reliées par un lien en pied de page. Elles ne partagent pas le même niveau de confidentialité : l'ancienne passerelle PWA permet un accès public aux données, alors que l'accès à la Web App Apps Script dépend des permissions de la feuille.

Pour installer la PWA, ouvre sa page GitHub Pages dans le navigateur : sur Android/Chrome, choisis **Installer l'application** ou **Ajouter à l'écran d'accueil**; sur iPhone/iPad, ouvre-la dans Safari et choisis **Partager > Sur l'écran d'accueil**. La PWA conserve une copie locale du catalogue après le premier chargement pour fonctionner hors ligne. La version Apps Script n'enregistre pas automatiquement de copie du catalogue hors ligne. Les utilisateurs autorisés de la version Apps Script peuvent toutefois consulter ou copier les données affichées.

Le lien **Google Sheet** du pied de page n'apparaît qu'après une lecture autorisée. Après toute modification du code Apps Script, mettez à jour le déploiement de la Web App.

## Relier le dossier `apps-script/` à son projet Apps Script

Le fichier `.clasp.json` indique à [clasp](https://github.com/google/clasp) quel projet Apps Script mettre à jour. Il n'est pas versionné : chaque copie locale a le sien. Il contient l'identifiant du projet (`scriptId`) et le dossier source :

```json
{
  "scriptId": "ID_DU_PROJET",
  "rootDir": "apps-script"
}
```

**Trouver l'identifiant d'un projet existant** : ouvrir le projet dans l'éditeur Apps Script (`script.google.com`, ou via **Extensions > Apps Script** depuis le Google Sheet), puis cliquer sur l'icône **Paramètres du projet** (⚙). L'**ID du script** s'affiche dans la section « Informations sur le projet ». Il faut un compte qui a accès à ce projet.

**Créer un nouveau projet** (à la place d'un projet existant) : une fois `clasp` installé, lancer depuis la racine du dépôt :

```bash
npm install -g @google/clasp
clasp login
clasp create --type webapp --title "Soirée cinéma" --rootDir apps-script
```

`clasp create` écrit alors `.clasp.json` tout seul. Il faut auparavant activer l'API Apps Script sur `script.google.com/home/usersettings`.

**Mettre à jour la Web App** : avec Node 20 ou plus et `.clasp.json` en place, une seule commande :

```bash
npm run deploy
```

Elle récupère le dernier `main` de GitHub, envoie `apps-script/` au projet et publie une nouvelle version sur le déploiement protégé existant (son URL ne change pas). La première fois sur un poste, elle ouvre la connexion Google. Elle ne touche pas à la passerelle de la PWA publique, décrite ci-dessous.

### Déploiement automatique depuis GitHub

L'action [`Déployer Apps Script`](.github/workflows/deploy-apps-script.yml) lance `npm run deploy` quand un changement de `apps-script/` arrive sur `main`. On peut aussi la lancer à la main : **Actions > Déployer Apps Script > Run workflow**. Elle ne demande jamais de connexion : elle échoue si un secret manque ou si Google refuse le jeton.

**Mise en place (une fois)**

1. Dans le dépôt sur GitHub, **Settings > Environments > New environment**, nom exact : `apps-script`.
2. Dans cet environnement, **Deployment branches and tags > Selected branches and tags > Add deployment branch or tag rule** : `main`. Les autres branches n'ont alors pas accès aux secrets.
3. Toujours dans l'environnement, **Environment secrets > Add environment secret**, deux fois (ne pas les créer comme secrets du dépôt, lisibles depuis toute branche) :

| Nom | Valeur |
| --- | --- |
| `APPS_SCRIPT_ID` | L'**ID du script** du projet protégé : le `scriptId` du `.clasp.json` local. |
| `CLASPRC_JSON` | Tout le contenu d'un fichier de connexion clasp, créé ci-dessous. |

Pour créer une connexion réservée à GitHub, sans toucher à celle du poste :

```bash
npx --yes @google/clasp@3.4.1 --auth ~/clasprc-github.json login
```

Copier tout le contenu de `~/clasprc-github.json` dans le secret, puis **supprimer ce fichier**. Avec la CLI GitHub, `gh secret set CLASPRC_JSON --env apps-script < ~/clasprc-github.json` évite le copier-coller. Ne jamais mettre ce contenu dans le dépôt, un ticket ou une conversation.

**Ce que ce jeton permet** : agir avec clasp sur **tous** les projets Apps Script du compte, pas seulement celui-ci. Pour limiter ce risque, on peut créer un compte Google dédié, l'inviter comme éditeur du seul projet protégé, activer pour lui l'API Apps Script, et faire la connexion ci-dessus avec ce compte. Il n'est pas vérifié qu'un éditeur non propriétaire puisse mettre à jour le déploiement existant : lancer l'action à la main pour le savoir, puis contrôler que l'application s'ouvre toujours. Les comptes de service ne sont pas une solution : la documentation de clasp les dit expérimentaux et non fonctionnels.

**Si le jeton ne marche plus** (accès révoqué, six mois sans utilisation, règle de session d'un compte d'entreprise) : refaire la connexion, remplacer `CLASPRC_JSON` et relancer l'action. Pour couper l'accès, retirer clasp dans les [accès tiers du compte Google](https://myaccount.google.com/permissions), ce qui déconnecte aussi les postes.

Le projet doit aussi avoir ces propriétés de script (**Paramètres du projet > Propriétés du script**) : `SPREADSHEET_ID` (l'identifiant du Google Sheet), et facultativement `FILM_SHEET_NAME` (défaut `Films`), `MEMBERS_SHEET_NAME` (défaut `Personnes`) et `VIEWS_SHEET_NAME` (défaut `Vu`).

## Passerelle de la PWA publique (`apps-script-pwa/`)

La PWA publique lit le catalogue par une seconde Web App, en lecture seule et sans connexion, dont le code est dans `apps-script-pwa/`. Elle s'exécute avec les droits de son propriétaire (`executeAs: "USER_DEPLOYING"`, `access: "ANYONE_ANONYMOUS"`) : ne jamais y ajouter de fonction qui écrit dans la feuille.

Elle doit avoir **son propre projet Apps Script**, distinct de celui de la Web App protégée. Mise en place, une fois :

1. Créer un projet vide sur `script.google.com` et ajouter la propriété de script `SPREADSHEET_ID` (et, si besoin, `FILM_SHEET_NAME`, `MEMBERS_SHEET_NAME` et `VIEWS_SHEET_NAME`).
2. Créer `.clasp-pwa.json` à la racine du dépôt (ignoré par Git) :

   ```json
   {
     "scriptId": "ID_DU_PROJET_DE_LA_PASSERELLE",
     "rootDir": "apps-script-pwa"
   }
   ```

3. Lancer `npm run deploy:pwa -- --create`.
4. Dans l'éditeur du projet, exécuter `getFilms` une fois pour autoriser la lecture de la feuille.
5. Mettre l'adresse `https://script.google.com/macros/s/IDENTIFIANT/exec` du nouveau déploiement dans `config.js`, changer `CACHE_NAME` dans `sw.js`, et publier sur `main`.
6. Vérifier le site, puis archiver l'ancien déploiement dans **Déployer > Gérer les déploiements**.

Ensuite, après chaque modification de `apps-script-pwa/` fusionnée dans `main` :

```bash
npm run deploy:pwa
```

## Ajouter un film

Dans la Web App protégée, **+ Ajouter un film** cherche le titre sur TMDB (films et séries), ajoute directement une ligne à la feuille avec âge, durée, genre et plateformes (l'affiche est enregistrée avec la ligne). Le formulaire ne s'ouvre que s'il y a un doute : film déjà listé, titre proche, ou fiche TMDB introuvable. L'âge vient de la classification française, souvent plus souple que le PEGI de la famille : à relire. Sans `TMDB_TOKEN` (voir ci-dessous), la saisie se fait à la main.

Les doublons sont signalés dès la saisie. Une fiche TMDB déjà listée ou un titre identique sont refusés (pour un remake, préciser l'année dans le titre : les votes sont rattachés au titre). Un titre seulement proche demande une confirmation.

La nouvelle ligne est insérée juste au-dessus du dernier film, dont elle reprend les formules et la mise en forme, sans les votes.

## Films vus

L'onglet `Vu` a une ligne par visionnage, avec les colonnes `Date`, `Film` (le titre du catalogue, majuscules indifférentes) et `Qui ?` (les initiales des prénoms, par exemple `APT`). Deux personnes ne doivent donc pas avoir la même initiale.

Le filtre **À voir** propose « Pas vus récemment » (par défaut), « Pas encore vus », « Tout le catalogue » et « Vus récemment », récemment voulant dire depuis moins de six mois. Un visionnage compte si au moins une des personnes présentes y était. Une ligne sans initiales compte pour tout le monde; sans date, elle compte comme un visionnage ancien.

Dans la Web App protégée, **Marquer vu** ajoute tout de suite une ligne à la date du jour avec les initiales des personnes présentes, ou complète celle du même film le même jour; **Annuler** la retire pendant quelques secondes. La PWA ne fait que lire : sa passerelle publique renvoie les dates et les initiales de chaque visionnage (à redéployer avec `npm run deploy:pwa`).

La recherche par titre ignore tous les filtres et les votes.

## Films à voir sur grand écran

Ajouter à la feuille une colonne `Sur grand écran` (en-tête en ligne 3, dans la zone filtrée pour suivre les tris) et mettre `oui` pour les films concernés. Les deux versions proposent alors un filtre **Grand écran** dans « Plus d'options ». La Web App protégée permet aussi de le changer depuis chaque fiche; la PWA reste en lecture seule. Sans cette colonne, rien ne s'affiche. Pour la PWA, redéployer sa passerelle avec `npm run deploy:pwa`.

## Disponibilité sur les plateformes

`updateAvailability` (dans `apps-script/Availability.gs`) met à jour la colonne `Dispo sur` pour Netflix, Disney+ et Amazon Prime en France, abonnement seulement. Les données viennent de JustWatch via l'API gratuite de TMDB; ces deux sources doivent rester citées en pied de page.

**Fonction facultative** : sans la propriété de script `TMDB_TOKEN`, il n'y a ni recherche TMDB ni disponibilités. `updateAvailability` s'arrête sans toucher au classeur et les crédits ne sont pas affichés.

**Activation (une fois)** :

1. Créer un compte sur [TMDB](https://www.themoviedb.org/settings/api) et copier le **jeton d'accès en lecture à l'API** (le long jeton, pas la « clé d'API » courte).
2. Le coller dans la propriété de script `TMDB_TOKEN`. Il ne va ni dans le dépôt, ni dans le classeur, où tous les éditeurs le verraient.
3. Dans l'éditeur Apps Script, exécuter `updateAvailability` et accepter les autorisations. Si le journal indique des films pas encore cherchés, relancer.
4. Dans **Déclencheurs > Ajouter un déclencheur**, choisir `updateAvailability`, « Déclencheur horaire », toutes les semaines. Il est créé à la main pour ne pas demander une autorisation de plus aux visiteurs de la Web App.
5. Pour la PWA, qui ne voit pas les propriétés du script, passer `SHOW_AVAILABILITY_CREDIT` à `true` dans `config.js` et changer `CACHE_NAME` dans `sw.js`. La Web App protégée affiche les crédits toute seule.

**Règles pour `Dispo sur`** : une cellule vide est remplie. Une cellule déjà remplie n'est pas complétée; on en retire seulement une des trois plateformes si le film n'y est plus (et si elle devient vide, on y met les plateformes actuelles). Les autres textes, comme « Caméléon », sont conservés.

**Colonne `TMDB`** (créée à droite de `Dispo sur`, dans la zone filtrée pour suivre les tris; on peut la masquer) :

| Valeur | Sens |
| --- | --- |
| `movie/123` ou `tv/123` | Film ou série confirmé. On peut aussi coller l'adresse de sa page TMDB. |
| `? movie/123 Titre (année)` | Suggestion à vérifier : enlever le `?` pour confirmer. `Dispo sur` n'est pas modifiée en attendant. |
| `-` | Ne jamais chercher cette ligne. |
| vide | Sera cherché à la prochaine exécution. |

Une correspondance est confirmée automatiquement si le titre est identique et la durée proche à 5 minutes près, ou, sans durée utilisable, si un seul résultat porte ce titre. Pour une série, la disponibilité est celle de la série entière, pas d'une saison.

## Affiches

Les deux versions affichent sur chaque fiche l'image dont l'adresse est dans la colonne `Affiche` (créée à droite de `TMDB`). La PWA publique les reçoit de sa passerelle (`apps-script-pwa/`), qui doit être déployée.

`updateAvailability` remplit les cellules `Affiche` **vides** des films dont la colonne `TMDB` est confirmée, et l'ajout d'un film depuis la Web App le fait tout de suite. L'adresse est enregistrée dans la feuille pour que l'affichage n'appelle jamais TMDB. Une cellule remplie n'est jamais écrasée : on peut y coller l'adresse `https` de n'importe quelle image. Après avoir corrigé une correspondance `TMDB`, vider la cellule `Affiche` pour qu'elle soit cherchée à nouveau. Sans image, la fiche de la Web App protégée montre le titre à la place; celle de la PWA reste sans vignette.

## Manifeste et accès de la Web App

Le fichier `apps-script/appsscript.json` est versionné. Il règle comment la Web App est exécutée et qui peut l'ouvrir :

```json
"webapp": {
  "executeAs": "USER_ACCESSING",
  "access": "ANYONE"
}
```

- **`executeAs: "USER_ACCESSING"`** : le code s'exécute avec les droits du visiteur, et non avec ceux du propriétaire du projet. Chaque personne lit la feuille, et écrit un vote, avec son propre compte Google.
- **`access: "ANYONE"`** : la page peut être ouverte sans connexion préalable. Ce choix est volontaire. La Web App n'est qu'une interface autour du Google Sheet : elle ne stocke aucune donnée et n'ajoute aucune logique d'accès. Le contrôle réel est donc le partage du classeur. Un visiteur sans droit sur la feuille ne peut pas en lire les données, car les appels s'exécutent avec ses propres droits. Un utilisateur qui a accès à la feuille peut lire le catalogue et les votes.

Conséquence à connaître : toute personne qui a des droits d'édition sur le Google Sheet peut modifier les votes de n'importe quel membre depuis la Web App, puisque `saveVote` ne vérifie pas l'identité du visiteur. Si cela devient un problème, la solution est de restreindre le partage du classeur, ou de passer à `"access": "DOMAIN"` ou `ANYONE_WITH_GOOGLE_ACCOUNT` pour exiger une connexion Google (ce qui ne change pas le contrôle par la feuille).

Une fois fusionnée dans `main`, toute modification de ce fichier est publiée comme le reste de `apps-script/`.

## État

Le code source des deux versions est dans le dépôt. `app.js` et `config.js` servent la PWA publique; `apps-script/` sert la Web App avec connexion Google. Les votes peuvent être modifiés depuis les pastilles des fiches dans la Web App protégée; la PWA reste en lecture seule. Les déploiements Apps Script doivent rester séparés pour préserver ces deux modes.
