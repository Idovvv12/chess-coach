// Publishes an update: node scripts/release.mjs "what changed" [--apk]
// Phones pick it up by themselves. --apk is only for changes in android/ or the plugins: those need a new install.
// Raise nothing by hand; version numbers live in www/version.json. --dry stops before anything goes online.
import { execFileSync, execSync } from 'node:child_process'; import { sign } from 'node:crypto'; import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
process.chdir(import.meta.dirname + '/..');
const args = process.argv.slice(2), notes = args.find(a => !a.startsWith('--')) || 'Improvements', dry = args.includes('--dry'), first = args.includes('--first');
const run = c => execSync(c, { stdio: 'inherit' }), APK = 'Chess Coach.apk';
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' });

run('npm test');
const V = JSON.parse(readFileSync('www/version.json', 'utf8'));
if (!first) V.v++;
if (args.includes('--apk') && !first) V.apk = V.v;
writeFileSync('www/version.json', `{ "v": ${V.v}, "apk": ${V.apk} }\n`);
if (args.includes('--apk')) {
  const g = 'android/app/build.gradle';
  writeFileSync(g, readFileSync(g, 'utf8').replace(/versionCode \d+/, `versionCode ${V.apk}`).replace(/versionName "[^"]*"/, `versionName "${V.apk}"`));
  rmSync('android/app/build/outputs/apk/release', { recursive: true, force: true });
  run('sh scripts/build.sh release');
  copyFileSync('android/app/build/outputs/apk/release/app-release.apk', APK);
}

rmSync('dist', { recursive: true, force: true }); mkdirSync('dist');
execFileSync('C:/Windows/System32/tar.exe', ['-a', '-cf', 'dist/www.zip', '-C', 'www', '.']);
const pass = readFileSync('android/keystore.properties', 'utf8').match(/password=(.*)/)[1].trim();
const key = execFileSync('openssl', ['pkcs12', '-in', 'android/chess-coach.jks', '-nocerts', '-nodes', '-passin', 'env:KS'], { env: { ...process.env, KS: pass }, encoding: 'utf8' });
const sig = sign('sha256', Buffer.concat([Buffer.from(`${V.v}\n`), readFileSync('dist/www.zip')]), key.slice(key.indexOf('-----BEGIN'))).toString('base64');
writeFileSync('dist/update.json', JSON.stringify({ ...V, sig }));
copyFileSync(APK, 'dist/Chess-Coach.apk');
if (dry) { console.log('dry run: version', V.v, 'is in dist/'); process.exit(); }

git('add', '-A');
const secret = git('ls-files').split('\n').filter(f => /\.(jks|keystore)$|keystore\.properties$|local\.properties$/.test(f));
if (secret.length) throw new Error('Refusing to upload: ' + secret);
if (git('status', '--porcelain')) git('commit', '-m', `Version ${V.v}: ${notes}\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`);
run('git push -u origin main');
execFileSync('gh', ['release', 'create', `v${V.v}`, 'dist/www.zip', 'dist/update.json', 'dist/Chess-Coach.apk', '--title', `Version ${V.v}`, '--notes', notes], { stdio: 'inherit' });
