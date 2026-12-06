import { p256 } from "@noble/curves/nist.js";
import { gcm } from "@noble/ciphers/aes.js";
import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import forge from "node-forge";

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 ? "=".repeat(4 - (b64.length % 4)) : "";
  const bin = atob(b64 + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function forgeBigIntToB64Url(bn: any): string {
  let hex = bn.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytesToBase64Url(bytes);
}

function b64UrlToForgeBigInt(b64url: string): any {
  const bytes = base64UrlToBytes(b64url);
  let hex = "";
  for (const b of bytes) hex += b.toString(16).padStart(2, "0");
  return new (forge as any).jsbn.BigInteger(hex || "0", 16);
}

function toU8(data: BufferSource): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return new Uint8Array(data);
}

export class FallbackCryptoKey {
  readonly isFallbackKey = true;
  readonly type: "public" | "private" | "secret";
  readonly algorithm: any;
  readonly extractable: boolean;
  readonly usages: KeyUsage[];
  readonly material: Uint8Array | JsonWebKey;

  constructor(
    type: "public" | "private" | "secret",
    algorithm: any,
    extractable: boolean,
    usages: KeyUsage[],
    material: Uint8Array | JsonWebKey,
  ) {
    this.type = type;
    this.algorithm = algorithm;
    this.extractable = extractable;
    this.usages = usages;
    this.material = material;
  }
}

export function isAnyCryptoKey(val: unknown): val is CryptoKey {
  return (
    (typeof CryptoKey !== "undefined" && val instanceof CryptoKey) ||
    Boolean((val as any)?.isFallbackKey)
  );
}

const fallbackSubtle = {
  async generateKey(
    algorithm: any,
    extractable: boolean,
    usages: KeyUsage[],
  ): Promise<any> {
    const name = typeof algorithm === "string" ? algorithm : algorithm.name;

    if (name === "AES-GCM") {
      const lenBytes = (algorithm.length || 256) / 8;
      const raw = crypto.getRandomValues(new Uint8Array(lenBytes));
      return new FallbackCryptoKey(
        "secret",
        algorithm,
        extractable,
        usages,
        raw,
      );
    }

    if (name === "ECDH") {
      const privBytes = p256.utils.randomSecretKey();
      const pubUncompressed = p256.getPublicKey(privBytes, false);
      const x = bytesToBase64Url(pubUncompressed.slice(1, 33));
      const y = bytesToBase64Url(pubUncompressed.slice(33, 65));
      const d = bytesToBase64Url(privBytes);

      const pubJwk: JsonWebKey = { kty: "EC", crv: "P-256", x, y, ext: true };
      const privJwk: JsonWebKey = { ...pubJwk, d };

      return {
        publicKey: new FallbackCryptoKey("public", algorithm, true, [], pubJwk),
        privateKey: new FallbackCryptoKey(
          "private",
          algorithm,
          extractable,
          usages,
          privJwk,
        ),
      };
    }

    if (name === "RSA-OAEP") {
      const keypair = forge.pki.rsa.generateKeyPair({
        bits: algorithm.modulusLength || 2048,
        e: 0x10001,
      });
      const pub = keypair.publicKey as any;
      const priv = keypair.privateKey as any;

      const pubJwk: JsonWebKey = {
        kty: "RSA",
        alg: "RSA-OAEP-256",
        n: forgeBigIntToB64Url(pub.n),
        e: forgeBigIntToB64Url(pub.e),
        ext: true,
      };
      const privJwk: JsonWebKey = {
        ...pubJwk,
        d: forgeBigIntToB64Url(priv.d),
        p: forgeBigIntToB64Url(priv.p),
        q: forgeBigIntToB64Url(priv.q),
        dp: forgeBigIntToB64Url(priv.dP),
        dq: forgeBigIntToB64Url(priv.dQ),
        qi: forgeBigIntToB64Url(priv.qInv),
      };

      return {
        publicKey: new FallbackCryptoKey(
          "public",
          algorithm,
          true,
          ["encrypt"],
          pubJwk,
        ),
        privateKey: new FallbackCryptoKey(
          "private",
          algorithm,
          extractable,
          ["decrypt"],
          privJwk,
        ),
      };
    }

    throw new Error(`Unsupported algorithm in fallback: ${name}`);
  },

  async exportKey(format: string, key: any): Promise<any> {
    if (format === "raw") {
      const mat = key.material as Uint8Array;
      return mat.buffer.slice(mat.byteOffset, mat.byteOffset + mat.byteLength);
    }
    if (format === "jwk") {
      return structuredClone(key.material);
    }
    throw new Error(`Unsupported export format: ${format}`);
  },

  async importKey(
    format: string,
    keyData: any,
    algorithm: any,
    extractable: boolean,
    usages: KeyUsage[],
  ): Promise<any> {
    const name = typeof algorithm === "string" ? algorithm : algorithm.name;
    if (format === "raw") {
      return new FallbackCryptoKey(
        "secret",
        { name },
        extractable,
        usages,
        new Uint8Array(toU8(keyData)),
      );
    }
    if (format === "jwk") {
      const isPrivate = Boolean(keyData.d);
      return new FallbackCryptoKey(
        isPrivate ? "private" : "public",
        { name },
        extractable,
        usages,
        structuredClone(keyData),
      );
    }
    throw new Error(`Unsupported import format: ${format}`);
  },
  async deriveKey(
    algorithm: any,
    baseKey: any,
    derivedKeyType: any,
    extractable: boolean,
    usages: KeyUsage[],
  ): Promise<any> {
    const name = typeof algorithm === "string" ? algorithm : algorithm.name;

    if (name === "PBKDF2") {
      const derivedBytes = await pbkdf2Async(
        sha256,
        baseKey.material as Uint8Array,
        toU8(algorithm.salt),
        { c: algorithm.iterations, dkLen: (derivedKeyType.length || 256) / 8 },
      );
      return new FallbackCryptoKey(
        "secret",
        derivedKeyType,
        extractable,
        usages,
        derivedBytes,
      );
    }

    if (name === "ECDH") {
      const privJwk = baseKey.material as JsonWebKey;
      const pubJwk = algorithm.public.material as JsonWebKey;

      const privBytes = base64UrlToBytes(privJwk.d!);
      const xBytes = base64UrlToBytes(pubJwk.x!);
      const yBytes = base64UrlToBytes(pubJwk.y!);

      const pubUncompressed = new Uint8Array(65);
      pubUncompressed[0] = 0x04;
      pubUncompressed.set(xBytes, 33 - xBytes.length);
      pubUncompressed.set(yBytes, 65 - yBytes.length);

      const sharedPoint = p256.getSharedSecret(
        privBytes,
        pubUncompressed,
        false,
      );
      const sharedX = sharedPoint.slice(1, 33);

      return new FallbackCryptoKey(
        "secret",
        derivedKeyType,
        extractable,
        usages,
        sharedX,
      );
    }

    throw new Error(`Unsupported deriveKey algorithm: ${name}`);
  },

  async encrypt(
    algorithm: any,
    key: any,
    data: BufferSource,
  ): Promise<ArrayBuffer> {
    const name = typeof algorithm === "string" ? algorithm : algorithm.name;
    const plain = toU8(data);

    if (name === "AES-GCM") {
      const iv = toU8(algorithm.iv);
      const aes = gcm(key.material as Uint8Array, iv);
      const cipher = aes.encrypt(plain);
      return cipher.buffer.slice(
        cipher.byteOffset,
        cipher.byteOffset + cipher.byteLength,
      );
    }

    if (name === "RSA-OAEP") {
      const jwk = key.material as JsonWebKey;
      const pubKey = (forge.pki as any).setRsaPublicKey(
        b64UrlToForgeBigInt(jwk.n!),
        b64UrlToForgeBigInt(jwk.e!),
      );
      let bin = "";
      for (let i = 0; i < plain.length; i++)
        bin += String.fromCharCode(plain[i]);

      const encryptedBin: string = pubKey.encrypt(bin, "RSA-OAEP", {
        md: forge.md.sha256.create(),
        mgf1: { md: forge.md.sha256.create() },
      });
      const out = new Uint8Array(encryptedBin.length);
      for (let i = 0; i < encryptedBin.length; i++)
        out[i] = encryptedBin.charCodeAt(i);
      return out.buffer;
    }

    throw new Error(`Unsupported encrypt algorithm: ${name}`);
  },

  async decrypt(
    algorithm: any,
    key: any,
    data: BufferSource,
  ): Promise<ArrayBuffer> {
    const name = typeof algorithm === "string" ? algorithm : algorithm.name;
    const cipher = toU8(data);

    if (name === "AES-GCM") {
      const iv = toU8(algorithm.iv);
      const aes = gcm(key.material as Uint8Array, iv);
      const plain = aes.decrypt(cipher);
      return plain.buffer.slice(
        plain.byteOffset,
        plain.byteOffset + plain.byteLength,
      );
    }

    if (name === "RSA-OAEP") {
      const jwk = key.material as JsonWebKey;
      const privKey = (forge.pki as any).setRsaPrivateKey(
        b64UrlToForgeBigInt(jwk.n!),
        b64UrlToForgeBigInt(jwk.e!),
        b64UrlToForgeBigInt(jwk.d!),
        b64UrlToForgeBigInt(jwk.p!),
        b64UrlToForgeBigInt(jwk.q!),
        b64UrlToForgeBigInt(jwk.dp!),
        b64UrlToForgeBigInt(jwk.dq!),
        b64UrlToForgeBigInt(jwk.qi!),
      );
      let bin = "";
      for (let i = 0; i < cipher.length; i++)
        bin += String.fromCharCode(cipher[i]);

      const decryptedBin: string = privKey.decrypt(bin, "RSA-OAEP", {
        md: forge.md.sha256.create(),
        mgf1: { md: forge.md.sha256.create() },
      });
      const out = new Uint8Array(decryptedBin.length);
      for (let i = 0; i < decryptedBin.length; i++)
        out[i] = decryptedBin.charCodeAt(i);
      return out.buffer;
    }

    throw new Error(`Unsupported decrypt algorithm: ${name}`);
  },
};

export function getSubtle(): SubtleCrypto {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  return fallbackSubtle as unknown as SubtleCrypto;
}
