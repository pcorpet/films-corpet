# Consignes pour les agents

## Déployer la Web App Apps Script

Le code de la Web App avec connexion Google est dans `apps-script/`. Après une modification de ce dossier, synchroniser et publier cette version avec `clasp` avant de considérer le changement comme déployé.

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

### À chaque modification de `apps-script/`

Depuis la racine du dépôt :

```sh
npx --yes @google/clasp push
npx --yes @google/clasp create-version "Description courte de la modification"
npx --yes @google/clasp deployments
npx --yes @google/clasp redeploy IDENTIFIANT_DU_DEPLOIEMENT_PROTEGE --versionNumber NUMERO_DE_VERSION --description "Description courte de la modification"
```

`clasp create-version` crée un instantané immuable du code envoyé. `clasp redeploy` fait pointer le déploiement existant de la Web App protégée vers cette nouvelle version. La syntaxe de redéploiement utilise les options `--versionNumber` et `--description` de la version actuelle de `clasp`.

Il existe aussi un ancien déploiement anonyme utilisé par la PWA (`config.js`). Ne pas le confondre avec le déploiement protégé et ne jamais le redéployer dans le cadre d'une modification de `apps-script/` : les deux modes ont des accès et des usages différents.

### URL dans GitHub Pages

Le lien de la Web App protégée figure dans `index.html` et `README.md`. En mettant à jour **le déploiement existant**, son URL et son identifiant de déploiement restent les mêmes : il n'y a donc normalement rien à changer sur la page GitHub Pages. Vérifier après le redéploiement que le lien existant ouvre la nouvelle version.

Si un nouveau déploiement est créé au lieu de redéployer l'existant, relever son URL `/exec` avec `npx --yes @google/clasp deployments`, puis mettre à jour les liens correspondants dans `index.html` et `README.md` et publier ces changements sur GitHub Pages. Ne modifier `config.js` que si l'ancien endpoint anonyme de la PWA a lui-même été remplacé, et conserver alors sa configuration distincte.
