// A software passkey authenticator for tests: makes the same objects a browser hands
// back from navigator.credentials.create() and .get(), base64url-encoded.
const crypto = require('crypto');

function cborHead(major, len) {
  if (len < 24) return Buffer.from([(major << 5) | len]);
  if (len < 256) return Buffer.from([(major << 5) | 24, len]);
  if (len < 65536) { const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(len, 1); return b; }
  const b = Buffer.alloc(5); b[0] = (major << 5) | 26; b.writeUInt32BE(len, 1); return b;
}

function cbor(v) {
  if (Buffer.isBuffer(v)) return Buffer.concat([cborHead(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v, 'utf8'); return Buffer.concat([cborHead(3, b.length), b]); }
  if (Number.isInteger(v)) return v >= 0 ? cborHead(0, v) : cborHead(1, -1 - v);
  if (Array.isArray(v)) return Buffer.concat([cborHead(4, v.length), ...v.map(cbor)]);
  if (v instanceof Map) {
    const parts = [cborHead(5, v.size)];
    for (const [k, val] of v) parts.push(cbor(k), cbor(val));
    return Buffer.concat(parts);
  }
  throw new Error('cbor: unsupported value');
}

const b64u = (b) => Buffer.from(b).toString('base64url');

function createAuthenticator({ alg = 'ES256' } = {}) {
  const pair = alg === 'EdDSA' ? crypto.generateKeyPairSync('ed25519') : crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const credentialId = crypto.randomBytes(16);
  let counter = 0;

  function coseKey() {
    const jwk = pair.publicKey.export({ format: 'jwk' });
    if (alg === 'EdDSA') return new Map([[1, 1], [3, -8], [-1, 6], [-2, Buffer.from(jwk.x, 'base64url')]]);
    return new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
  }

  function authData(rpId, { attested = false, flags = 0x05, count } = {}) {
    const head = Buffer.alloc(37);
    crypto.createHash('sha256').update(rpId).digest().copy(head, 0);
    head[32] = flags | (attested ? 0x40 : 0);
    head.writeUInt32BE(count, 33);
    if (!attested) return head;
    const idLen = Buffer.alloc(2);
    idLen.writeUInt16BE(credentialId.length);
    return Buffer.concat([head, Buffer.alloc(16), idLen, credentialId, cbor(coseKey())]);
  }

  function clientData(type, challenge, origin) {
    return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  }

  return {
    credentialId: b64u(credentialId),
    /** opts.publicKey from /passkeys/register/options. */
    create(publicKey, origin, overrides = {}) {
      const cd = clientData('webauthn.create', overrides.challenge || publicKey.challenge, overrides.origin || origin);
      const ad = authData(overrides.rpId || publicKey.rp.id, { attested: true, flags: overrides.flags ?? 0x05, count: counter });
      const att = cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]));
      return {
        id: b64u(credentialId), rawId: b64u(credentialId), type: 'public-key', transports: ['internal', 'hybrid'],
        response: { clientDataJSON: b64u(cd), attestationObject: b64u(att) },
      };
    },
    /** opts.publicKey from a passkey sign-in options call. */
    get(publicKey, origin, overrides = {}) {
      if (overrides.count === undefined) counter += 1;
      const cd = clientData('webauthn.get', overrides.challenge || publicKey.challenge, overrides.origin || origin);
      const ad = authData(overrides.rpId || publicKey.rpId, { flags: overrides.flags ?? 0x05, count: overrides.count ?? counter });
      const signed = Buffer.concat([ad, crypto.createHash('sha256').update(cd).digest()]);
      const sig = crypto.sign(alg === 'EdDSA' ? null : 'sha256', signed, pair.privateKey);
      return {
        id: b64u(credentialId), rawId: b64u(credentialId), type: 'public-key',
        response: { clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(sig), userHandle: null },
      };
    },
  };
}

module.exports = { createAuthenticator, cbor };
