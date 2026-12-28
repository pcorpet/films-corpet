// Publie le main de GitHub sur l'une des deux Web Apps :
//   npm run deploy       la Web App protégée (apps-script/)
//   npm run deploy:pwa   la passerelle publique de la PWA (apps-script-pwa/)
// La GitHub Action .github/workflows/deploy-apps-script.yml lance la première.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Déploiement protégé (celui de l'URL du README).
const PROTECTED_DEPLOYMENT_ID = 'AKfycbxDvLP84Muu9USOK2tMRv-9JPnbfpCKmprKyLczCS00R6gN8yA4ZY8S9ZYzGikZMUY9xQ';
const CLASP = ['--yes', '@google/clasp@3.4.1'];

// Sur GitHub, personne ne peut répondre à une connexion Google.
const ci = process.env.GITHUB_ACTIONS === 'true';

const args = process.argv.slice(2);
const pwa = args.includes('pwa');
// --create : premier envoi de la passerelle, qui n'a pas encore de déploiement.
const create = pwa && args.includes('--create');
const projectFile = pwa ? '.clasp-pwa.json' : '.clasp.json';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));

function fail(message) {
  console.error(`\nDéploiement annulé : ${message}`);
  process.exit(1);
}

function run(command, args) {
  const { status } = spawnSync(command, args, { stdio: 'inherit' });
  if (status !== 0) fail(`« ${command} ${args.join(' ')} » a échoué.`);
}

function read(command, args) {
  return execFileSync(command, args, { encoding: 'utf8' }).trim();
}

const clasp = (...rest) => run('npx', [...CLASP, '--project', projectFile, ...rest]);

if (!existsSync(projectFile)) fail(`${projectFile} manque à la racine du dépôt (voir le README).`);
if (read('git', ['status', '--porcelain'])) {
  fail('il reste des modifications non commitées. Les commiter ou les mettre de côté (git stash -u).');
}

// Récupère la dernière version de GitHub.
const before = read('git', ['rev-parse', 'HEAD']);
run('git', ['switch', 'main']);
run('git', ['pull', '--ff-only', 'origin', 'main']);
const head = read('git', ['rev-parse', 'HEAD']);
if (head !== read('git', ['rev-parse', 'FETCH_HEAD'])) {
  fail('le main local contient des commits absents de GitHub.');
}
// Si le code a changé, ce script aussi a pu changer : on repart de sa nouvelle version.
if (head !== before && !process.env.DEPLOY_RESTARTED) {
  process.env.DEPLOY_RESTARTED = '1';
  run(process.execPath, ['scripts/deploy.mjs', ...args]);
  process.exit(0);
}

// Les deux dossiers ont des manifestes opposés : envoyer la passerelle anonyme dans le
// projet protégé, ou l'inverse, exposerait ou casserait l'application.
const project = JSON.parse(readFileSync(projectFile, 'utf8'));
const folder = pwa ? 'apps-script-pwa' : 'apps-script';
if (project.rootDir !== folder) fail(`${projectFile} doit avoir "rootDir": "${folder}".`);
const otherFile = pwa ? '.clasp.json' : '.clasp-pwa.json';
if (existsSync(otherFile) && JSON.parse(readFileSync(otherFile, 'utf8')).scriptId === project.scriptId) {
  fail('.clasp.json et .clasp-pwa.json visent le même projet Apps Script; il en faut deux.');
}

// La passerelle redéploie l'adresse que la PWA appelle, lue dans config.js.
const deploymentId = pwa
  ? readFileSync('config.js', 'utf8').match(/FILM_API_URL = "https:\/\/script\.google\.com\/macros\/s\/([\w-]+)\/exec"/)?.[1]
  : PROTECTED_DEPLOYMENT_ID;
if (!create && !deploymentId) fail('FILM_API_URL de config.js ne contient pas d’adresse /exec.');
if (pwa && deploymentId === PROTECTED_DEPLOYMENT_ID) fail('config.js pointe sur la Web App protégée.');

if (ci) {
  // L'erreur de JSON.parse recopierait un morceau du secret dans le journal public.
  let token;
  try {
    token = JSON.parse(readFileSync(join(homedir(), '.clasprc.json'), 'utf8')).tokens.default;
  } catch {}
  if (!token?.refresh_token) {
    fail('CLASPRC_JSON n’est pas un fichier de connexion clasp complet (voir le README).');
  }
  // GitHub ne masque que le secret entier : masquer aussi chacun de ses jetons.
  for (const key of ['refresh_token', 'access_token', 'id_token', 'client_secret']) {
    if (token[key]) console.log(`::add-mask::${token[key]}`);
  }
} else {
  // Connexion Google, demandée seulement la première fois sur ce poste.
  const user = JSON.parse(read('npx', [...CLASP, 'show-authorized-user', '--json']));
  if (!user.loggedIn) clasp('login');
}

// Avant tout envoi : la connexion marche, et le déploiement à mettre à jour appartient bien
// à ce projet. Sinon un mauvais scriptId écraserait le code d'un autre projet.
if (!create) {
  const { status, stdout } = spawnSync(
    'npx',
    [...CLASP, '--project', projectFile, 'list-deployments', '--json'],
    { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] },
  );
  if (status !== 0) {
    fail(ci
      ? 'Google refuse l’accès au projet. Si le jeton a expiré ou a été révoqué, mettre à jour CLASPRC_JSON (voir le README).'
      : `impossible de lire les déploiements. Si la connexion a expiré : npx ${CLASP.join(' ')} login`);
  }
  if (!JSON.parse(stdout).some((deployment) => deployment.deploymentId === deploymentId)) {
    fail(`le projet désigné par ${projectFile} ne contient pas le déploiement à mettre à jour.`);
  }
}

const description = read('git', ['log', '-1', '--format=%h %s']);
// --force : le manifeste du dépôt fait foi, sans question interactive.
clasp('push', '--force');
// Sans --versionNumber, clasp crée la version puis y fait pointer le déploiement.
if (create) {
  clasp('create-deployment', '--description', description);
  console.log('\nReporter l’identifiant ci-dessus dans FILM_API_URL (config.js), voir le README.');
} else {
  clasp('update-deployment', deploymentId, '--description', description);
}
console.log(`\nDéployé : ${description}`);
