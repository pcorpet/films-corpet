# Consignes pour les agents

## Déployer la Web App Apps Script

Le code de la Web App avec connexion Google est dans `apps-script/`. Quand un changement de ce dossier arrive sur `main`, la GitHub Action `.github/workflows/deploy-apps-script.yml` le déploie. Ne le considérer comme déployé qu'après la réussite de cette action.

Fusionner dans `main` publie donc l'application : ne pas fusionner sans l'accord demandé pour une mise en production.

L'action lit les secrets `CLASPRC_JSON` et `APPS_SCRIPT_ID` de l'environnement GitHub `apps-script`, réservé à `main` (voir le README). Ne jamais demander leur valeur, ne jamais les afficher, et ne pas donner ces secrets à un workflow déclenché par une pull request. L'action ne déploie jamais `apps-script-pwa/`.

### Configuration initiale (une fois par poste)

1. Installer Node.js. Utiliser le paquet Google explicitement avec `npx --yes @google/clasp` (ne pas supposer que la commande système `clasp` désigne cet outil).
2. Activer l'API Apps Script dans les paramètres du compte : <https://script.google.com/home/usersettings>.
3. S'authentifier avec `npx --yes @google/clasp login` avec le compte qui possède ou peut modifier le projet.
4. Configurer `.clasp.json` à la racine du dépôt pour cibler le projet Apps Script protégé et son dossier source. Exemple (remplacer l'identifiant) :

   ```json
   {
     "scriptId": "IDENTIFIANT_DU_PROJET_APPS_SCRIPT",
     "rootDir": "apps-script"
   }
   ```

`.clasp.json` n'est pas versionné (il est ignoré par Git) : chaque copie locale a le sien. Vérifier le `scriptId` et `rootDir` avant le premier envoi, et voir le README pour le créer ou retrouver l'identifiant du projet. Le manifeste `apps-script/appsscript.json` doit rester présent dans `rootDir`, avec ses réglages Apps Script existants. `clasp push` échoue si le manifeste manque.

Le dépôt conserve la source serveur sous `apps-script/Code.gs`. Ne pas ajouter un doublon `Code.js` avec le même code : `clasp` peut signaler ces noms comme conflictuels. Apps Script affiche les fichiers serveur avec l'extension `.gs` dans son éditeur.

Ne jamais committer les identifiants OAuth ou jetons (`.clasprc.json`).

### Déployer à la main

Si l'action ne peut pas le faire, une fois la modification fusionnée dans `main`, depuis la racine du dépôt :

```sh
npm run deploy
```

La commande (`scripts/deploy.mjs`) passe sur `main`, récupère la dernière version de GitHub, demande la connexion Google si besoin, envoie le code avec `clasp push --force`, puis crée une version et y fait pointer le déploiement protégé. Elle s'arrête s'il reste des modifications non commitées ou des commits absents de GitHub. Elle vérifie avant l'envoi que le déploiement protégé appartient au projet visé. Elle suppose que `.clasp.json` existe déjà. Le manifeste du dépôt remplace celui du projet : faire les réglages dans `apps-script/appsscript.json`, pas dans l'éditeur.

La PWA utilise une autre Web App, anonyme et en lecture seule (`config.js`), dont le code est dans `apps-script-pwa/`, dans un projet Apps Script distinct (`.clasp-pwa.json`). Elle se déploie avec `npm run deploy:pwa` (voir le README). Ne pas la confondre avec la Web App protégée, ne jamais envoyer le code de `apps-script/` dans son projet et ne pas y ajouter de fonction d'écriture : les deux modes ont des accès et des usages différents.

### URL dans GitHub Pages

Le lien de la Web App protégée figure dans `index.html` et `README.md`. En mettant à jour **le déploiement existant**, son URL et son identifiant de déploiement restent les mêmes : il n'y a donc normalement rien à changer sur la page GitHub Pages. Vérifier après le redéploiement que le lien existant ouvre la nouvelle version.

Si un nouveau déploiement est créé au lieu de redéployer l'existant, relever son URL `/exec` avec `npx --yes @google/clasp deployments`, puis mettre à jour les liens correspondants dans `index.html` et `README.md` et publier ces changements sur GitHub Pages. Ne modifier `config.js` que si l'ancien endpoint anonyme de la PWA a lui-même été remplacé, et conserver alors sa configuration distincte.
