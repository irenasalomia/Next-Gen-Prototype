// Browser side of the live ticket code (see qr.ts). Runs on the fan's phone with Web Crypto,
// so the code keeps changing even without signal.
export const STEP_SECONDS = 10;

const keyCache = new Map<string, Promise<CryptoKey>>();

function fromBase64url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toBase64url(buf: ArrayBuffer): string {
  let bin = "";
  new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function importKey(key: string) {
  let k = keyCache.get(key);
  if (!k) {
    k = crypto.subtle.importKey("raw", fromBase64url(key) as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    keyCache.set(key, k);
  }
  return k;
}

export async function liveCode(ticketId: string, key: string, ms = Date.now()): Promise<string> {
  const w = Math.floor(ms / 1000 / STEP_SECONDS);
  const sig = await crypto.subtle.sign("HMAC", await importKey(key), new TextEncoder().encode(`${ticketId}.${w}`));
  return `t2.${ticketId}.${w}.${toBase64url(sig).slice(0, 22)}`;
}
