import {readFile, writeFile, mkdir, readdir, rename, rm, chmod} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve, join, relative, dirname} from 'node:path';
import {randomBytes} from 'node:crypto';
import {iterations, bytes, b64, random, identity, derive, seal} from '../public/crypto.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const configPath = join(root, 'auth.users.local.json');
const source = join(root, 'protected');
const output = join(root, 'dist');
const temp = join(root, '.auth-build-' + randomBytes(8).toString('hex'));
const config = JSON.parse(await readFile(configPath, 'utf8'));
if (!Array.isArray(config.users) || !config.users.length) throw new Error('Configure at least one account');
await chmod(configPath, 0o600);
const names = new Set();
for (const user of config.users) {
  if (typeof user.username !== 'string' || typeof user.password !== 'string' ||
      !user.username.trim() || user.password.length < 16 || user.password.startsWith('REPLACE_')) {
    throw new Error('Each account needs a username and a unique password of at least 16 characters');
  }
  const name = user.username.normalize('NFKC').trim().toLowerCase();
  if (names.has(name)) throw new Error('Duplicate account');
  names.add(name);
}
const files = {};
async function collect(directory) {
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    if (entry.isSymbolicLink()) throw new Error('Symlinks are not supported');
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await collect(path);
    else files[relative(source, path).replaceAll('\\', '/')] = (await readFile(path)).toString('base64');
  }
}
await collect(source);
if (!files['index.html']) throw new Error('Missing protected/index.html');
const buildId = b64(random(24));
const lookupSalt = b64(random(32));
const dek = await crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, true, ['encrypt', 'decrypt']);
const rawDek = await crypto.subtle.exportKey('raw', dek);
const users = [];
for (const user of config.users) {
  const id = await identity(user.username, lookupSalt);
  const salt = b64(random(32));
  const kek = await derive(user.password, salt);
  users.push({id, salt, wrapped: await seal(kek, rawDek, buildId + ':dek:' + id)});
}
const payload = await seal(dek, bytes(JSON.stringify({files})), buildId + ':payload');
new Uint8Array(rawDek).fill(0);
const manifest = {version: 1, buildId, lookupSalt, iterations, users, payloadIV: payload.iv};
await mkdir(temp);
try {
  for (const name of await readdir(join(root, 'public'))) {
    const data = await readFile(join(root, 'public', name));
    await writeFile(join(temp, name), name === 'index.html' ? data.toString().replaceAll('__CONTENT_NONCE__', b64(random(24))) : data);
  }
  const shell = await readFile(join(temp, 'index.html'));
  for (const name of Object.keys(files).filter(name => name.endsWith('.html'))) {
    await mkdir(dirname(join(temp, name)), {recursive: true});
    await writeFile(join(temp, name), shell);
  }
  await writeFile(join(temp, '404.html'), shell);
  await writeFile(join(temp, 'auth-manifest.json'), JSON.stringify(manifest));
  await writeFile(join(temp, 'payload.bin'), Buffer.from(payload.data, 'base64'));
  await writeFile(join(temp, '.nojekyll'), '');
  // Only this explicit set can leave the build. No source, secrets or PDF are copied.
  const allowed = new Set(['index.html','404.html','auth.js','crypto.js','auth.css','robots.txt',
    'auth-manifest.json','payload.bin','.nojekyll', ...Object.keys(files).filter(n => n.endsWith('.html'))]);
  for (const name of await readdir(temp)) {
    if (!allowed.has(name)) throw new Error('Unexpected output file');
    const data = await readFile(join(temp, name));
    for (const user of config.users) {
      if (data.includes(Buffer.from(user.password)) || data.includes(Buffer.from(user.username))) {
        throw new Error('Credential leakage detected');
      }
    }
    for (const [path, encoded] of Object.entries(files)) {
      if (!path.endsWith('.html')) continue;
      const html = Buffer.from(encoded, 'base64').toString('utf8');
      for (const match of html.matchAll(/>([^<]{24,})</g)) {
        const text = match[1].trim();
        if (text.length >= 24 && data.includes(Buffer.from(text))) throw new Error('Protected content leakage detected');
      }
    }
  }
  await rm(output, {recursive: true, force: true});
  await rename(temp, output);
  console.log('Encrypted build complete. ' + Object.keys(files).length + ' protected files.');
} catch (error) {
  await rm(temp, {recursive: true, force: true});
  throw error;
}
