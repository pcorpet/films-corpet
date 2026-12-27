// Publie le main de GitHub sur la Web App protégée : `npm run deploy`.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Déploiement protégé (celui de l'URL du README), jamais l'ancien endpoint de la PWA.
const DEPLOYMENT_ID = 'AKfycbxDvLP84Muu9USOK2tMRv-9JPnbfpCKmprKyLczCS00R6gN8yA4ZY8S9ZYzGikZMUY9xQ';
const CLASP = ['--yes', '@google/clasp@3.4.1'];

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

const clasp = (...args) => run('npx', [...CLASP, ...args]);

if (!existsSync('.clasp.json')) fail('.clasp.json manque à la racine du dépôt (voir le README).');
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
  run(process.execPath, ['scripts/deploy.mjs']);
  process.exit(0);
}

// Connexion Google, demandée seulement la première fois sur ce poste.
const user = JSON.parse(read('npx', [...CLASP, 'show-authorized-user', '--json']));
if (!user.loggedIn) clasp('login');

const description = read('git', ['log', '-1', '--format=%h %s']);
// --force : le manifeste du dépôt fait foi, sans question interactive.
clasp('push', '--force');
// Sans --versionNumber, clasp crée la version puis y fait pointer le déploiement.
clasp('update-deployment', DEPLOYMENT_ID, '--description', description);
console.log(`\nDéployé : ${description}`);
