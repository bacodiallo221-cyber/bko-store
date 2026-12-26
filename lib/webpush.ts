// Envoi d'alertes (Web Push) : contenu chiffré de bout en bout (RFC 8291), lisible seulement par le téléphone qui le reçoit.
const te = new TextEncoder();
export const enc = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString('base64url');
export const dec = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) {
  const k = await crypto.subtle.importKey('raw', ikm as any, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as any, info: info as any }, k, len * 8));
}
export async function encrypt(text: string, p256dh: string, auth: string) {
  const ua = dec(p256dh), secret = dec(auth); if (ua.length !== 65 || secret.length < 16) throw new Error('BAD_KEYS');
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const as = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const pub = await crypto.subtle.importKey('raw', ua as any, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, pair.privateKey, 256));
  const ikm = await hkdf(secret, shared, cat(te.encode('WebPush: info\0'), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek as any, 'AES-GCM', false, ['encrypt']);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as any }, key, cat(te.encode(text), new Uint8Array([2])) as any));
  return cat(salt, new Uint8Array([0, 0, 16, 0, 65]), as, body);
}

let keyCache: { pub: string; key: CryptoKey } | null = null;
export async function signer(pub: string) {
  if (keyCache && keyCache.pub === pub) return keyCache.key;
  const d = (process.env.VAPID_PRIVATE_KEY || '').trim(); if (!d) throw new Error('NO_PRIVATE_KEY');
  const raw = dec(pub); if (raw.length !== 65 || raw[0] !== 4) throw new Error('BAD_PUBLIC_KEY');
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: enc(raw.slice(1, 33)), y: enc(raw.slice(33, 65)), d, ext: false }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  keyCache = { pub, key }; return key;
}
async function vapidJwt(aud: string, key: CryptoKey) {
  const h = enc(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const c = enc(te.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://zelvo-afrique.vercel.app' })));
  return h + '.' + c + '.' + enc(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(h + '.' + c)));
}
// Renvoie 'ok', 'gone' (téléphone désabonné) ou 'ko'.
export async function send(t: { endpoint: string; p256dh?: string | null; auth_key?: string | null }, msg: any, pub: string, key: CryptoKey): Promise<'ok' | 'gone' | 'ko'> {
  try {
    const headers: Record<string, string> = { Authorization: 'vapid t=' + (await vapidJwt(new URL(t.endpoint).origin, key)) + ', k=' + pub, TTL: '3600', Urgency: 'high' };
    let body: Uint8Array | undefined;
    // Clés du téléphone absentes ou abîmées : l'alerte part quand même, sans contenu (texte par défaut).
    if (t.p256dh && t.auth_key) { try { body = await encrypt(JSON.stringify(msg), t.p256dh, t.auth_key); headers['Content-Encoding'] = 'aes128gcm'; headers['Content-Type'] = 'application/octet-stream'; } catch { body = undefined; } }
    if (!body) headers['Content-Length'] = '0';
    const r = await fetch(t.endpoint, { method: 'POST', headers, body: body as any, signal: AbortSignal.timeout(8000) });
    return r.status === 404 || r.status === 410 ? 'gone' : r.ok ? 'ok' : 'ko';
  } catch { return 'ko'; }
}
