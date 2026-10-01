// Per-session encryption for the game calls that must not travel as readable JSON (Stack Builder).
// There is NO secret in this file. The first time a call needs it, the browser makes a throw-away ECDH
// (P-256) key pair, sends only the public half to the server and gets the server's public half back; both
// sides then derive the same AES-256 key. The private key is non-extractable, the AES key is kept in memory
// only, and every session has its own. Each request is sealed with AES-GCM and carries a timestamp and a
// random nonce, so the server refuses a copy of it. Backend counterpart: Application/Common/GamePayloadCrypto.cs.
//   enc = base64( 12-byte nonce | ciphertext | 16-byte tag ), associated data = "customerId|kid",
//   plaintext = { t: timestamp, d: body }.

export interface KeyExchangeReply { kid: string; serverPublicKey: string; }
export type KeyExchange = (customerId: string, publicKeyB64: string) => Promise<KeyExchangeReply>;

interface Session { kid: string; key: CryptoKey; expiresAt: number; }

const sessions = new Map<string, Session>();
const exchanging = new Map<string, Promise<Session>>();
const REFRESH_BEFORE_MS = 5 * 60 * 1000;
const SESSION_LIFETIME_MS = 11 * 60 * 60 * 1000; // the server keeps a key for 12h; renew a little earlier

const toB64 = (bytes: Uint8Array): string => {
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
};
const fromB64 = (b64: string): Uint8Array => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const ecdh = { name: 'ECDH', namedCurve: 'P-256' } as const;

async function establish(customerId: string, exchange: KeyExchange): Promise<Session> {
  const pair = await crypto.subtle.generateKey(ecdh, false, ['deriveBits']);
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const reply = await exchange(customerId, toB64(publicRaw));

  const serverKey = await crypto.subtle.importKey('raw', fromB64(reply.serverPublicKey), ecdh, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: serverKey }, pair.privateKey, 256);
  const aesBytes = await crypto.subtle.digest('SHA-256', shared); // the server derives SHA-256(shared secret) too
  const key = await crypto.subtle.importKey('raw', aesBytes, 'AES-GCM', false, ['encrypt']);
  return { kid: reply.kid, key, expiresAt: Date.now() + SESSION_LIFETIME_MS };
}

async function sessionFor(customerId: string, exchange: KeyExchange): Promise<Session> {
  const current = sessions.get(customerId);
  if (current && current.expiresAt - REFRESH_BEFORE_MS > Date.now()) return current;

  let inflight = exchanging.get(customerId);
  if (!inflight) {
    inflight = establish(customerId, exchange)
      .then((s) => { sessions.set(customerId, s); return s; })
      .finally(() => exchanging.delete(customerId));
    exchanging.set(customerId, inflight);
  }
  return inflight;
}

/** Forgets the session key (used when the server says it no longer knows it, e.g. after a restart). */
export function forgetPayloadSession(customerId: string | number): void {
  sessions.delete(String(customerId));
}

export async function encryptPayload(
  payload: unknown,
  customerId: string | number,
  exchange: KeyExchange,
  nowMs: () => number,
): Promise<{ customerId: string | number; kid: string; enc: string }> {
  const id = String(customerId);
  const session = await sessionFor(id, exchange);
  const text = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: text.encode(`${id}|${session.kid}`) },
      session.key,
      text.encode(JSON.stringify({ t: nowMs(), d: payload })),
    ),
  );
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return { customerId, kid: session.kid, enc: toB64(out) };
}
