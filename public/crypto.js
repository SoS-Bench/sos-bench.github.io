export const iterations = 600000;
const encoder = new TextEncoder();
export const bytes = text => encoder.encode(text);
export const b64 = data => {
  let text = '';
  for (const byte of new Uint8Array(data)) text += String.fromCharCode(byte);
  return btoa(text);
};
export const unb64 = text => Uint8Array.from(atob(text), char => char.charCodeAt(0));
export const random = length => crypto.getRandomValues(new Uint8Array(length));
export async function identity(username, salt) {
  const name = username.normalize('NFKC').trim().toLowerCase();
  return b64(await crypto.subtle.digest('SHA-256', bytes(salt + '\0' + name)));
}
export async function derive(password, salt, rounds = iterations) {
  if (rounds !== iterations) throw new Error('Unsupported KDF');
  const material = await crypto.subtle.importKey('raw', bytes(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {name: 'PBKDF2', salt: unb64(salt), iterations: rounds, hash: 'SHA-256'},
    material, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']
  );
}
export async function seal(key, data, aad) {
  const iv = random(12);
  const encrypted = await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: bytes(aad)}, key, data);
  return {iv: b64(iv), data: b64(encrypted)};
}
export async function open(key, packet, aad) {
  return crypto.subtle.decrypt(
    {name: 'AES-GCM', iv: unb64(packet.iv), additionalData: bytes(aad)}, key, unb64(packet.data)
  );
}
export async function unlock(manifest, username, password) {
  const id = await identity(username, manifest.lookupSalt);
  const entry = manifest.users.find(user => user.id === id);
  const candidate = entry || manifest.users[0];
  const kek = await derive(password, candidate.salt, manifest.iterations);
  const raw = await open(kek, candidate.wrapped, manifest.buildId + ':dek:' + id);
  if (!entry) throw new Error('Invalid credentials');
  return raw;
}
