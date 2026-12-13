/* Vault: passphrase encryption (PBKDF2-SHA256 → AES-256-GCM) via WebCrypto.
   The repo only ever holds the encrypted envelope. Works in browsers and Node 20+. */
(function (root) {
  'use strict';
  const ITER = 600000;
  const subtle = (root.crypto || globalThis.crypto).subtle;
  const rand = (n) => (root.crypto || globalThis.crypto).getRandomValues(new Uint8Array(n));
  const enc = new TextEncoder(), dec = new TextDecoder();

  function b64(bytes) {
    let s = ''; const a = new Uint8Array(bytes);
    for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(s) { const bin = atob(s); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }

  async function key(pass, salt, iter) {
    const base = await subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function seal(obj, pass) {
    const salt = rand(16), iv = rand(12);
    const k = await key(pass, salt, ITER);
    const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(JSON.stringify(obj)));
    return { format: 'lift-vault/v1', kdf: 'PBKDF2-SHA256', iter: ITER, cipher: 'AES-256-GCM', salt: b64(salt), iv: b64(iv), ct: b64(ct), updatedAt: obj.updatedAt || Date.now() };
  }

  async function open(env, pass) {
    if (!env || env.format !== 'lift-vault/v1') throw new Error('Not a lift vault file');
    const k = await key(pass, unb64(env.salt), env.iter);
    try {
      const pt = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, k, unb64(env.ct));
      return JSON.parse(dec.decode(pt));
    } catch (e) { throw new Error('Wrong passphrase'); }
  }

  // UTF-8 safe base64 for the GitHub contents API
  const toB64Text = (s) => b64(enc.encode(s));
  const fromB64Text = (s) => dec.decode(unb64(s.replace(/\s/g, '')));

  const api = { seal, open, toB64Text, fromB64Text };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LiftVault = api;
})(typeof window !== 'undefined' ? window : globalThis);
