import { getSubtle, isAnyCryptoKey } from "./subtle-fallback";

// Вспомогательные функции кодирования ArrayBuffer <-> Base64
function bufToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBuf(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface UserKeyBundle {
  ecdhPrivateJwk: JsonWebKey;
  rsaPrivateJwk: JsonWebKey;
}

export interface PublicKeyBundle {
  ecdhPublicJwk: JsonWebKey;
  rsaPublicJwk: JsonWebKey;
}

export class ChatCryptoService {
  // ------------------------------------------------------------------
  // 1. ГЕНЕРАЦИЯ КЛЮЧЕЙ ПРИ ПЕРВОЙ РЕГИСТРАЦИИ И РЕЗЕРВНАЯ КОПИЯ ПО PIN
  // ------------------------------------------------------------------

  /**
   * Генерирует пары ключей пользователя и шифрует приватную часть PIN-кодом
   */
  async generateAndEncryptUserKeys(pinCode: string): Promise<{
    publicKey: string;
    encryptedPrivateKey: string;
    keySalt: string;
    unlockedKeys: UserKeyBundle;
  }> {
    // 1. Пара ECDH для приватных диалогов
    const ecdhPair = await getSubtle().generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveKey"],
    );

    // 2. Пара RSA-OAEP для получения ключей групповых чатов
    const rsaPair = await getSubtle().generateKey(
      {
        name: "RSA-OAEP",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["encrypt", "decrypt"],
    );

    const publicBundle: PublicKeyBundle = {
      ecdhPublicJwk: await getSubtle().exportKey("jwk", ecdhPair.publicKey),
      rsaPublicJwk: await getSubtle().exportKey("jwk", rsaPair.publicKey),
    };

    const privateBundle: UserKeyBundle = {
      ecdhPrivateJwk: await getSubtle().exportKey("jwk", ecdhPair.privateKey),
      rsaPrivateJwk: await getSubtle().exportKey("jwk", rsaPair.privateKey),
    };

    // 3. Шифруем приватную связку ключей PIN-кодом для хранения на сервере
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const pinKey = await this.deriveKeyFromPin(pinCode, salt);

    const encodedPriv = new TextEncoder().encode(JSON.stringify(privateBundle));
    const encryptedPrivBuf = await getSubtle().encrypt(
      { name: "AES-GCM", iv },
      pinKey,
      encodedPriv,
    );

    // Упаковываем IV + зашифрованные ключи в единый JSON
    const backupPayload = JSON.stringify({
      iv: bufToBase64(iv),
      data: bufToBase64(encryptedPrivBuf),
    });

    return {
      publicKey: JSON.stringify(publicBundle),
      encryptedPrivateKey: backupPayload,
      keySalt: bufToBase64(salt),
      unlockedKeys: privateBundle,
    };
  }

  /**
   * Расшифровывает приватные ключи пользователя при входе с нового устройства по PIN-коду
   */
  async unlockPrivateKeys(
    encryptedPrivateKeyJson: string,
    keySaltBase64: string,
    pinCode: string,
  ): Promise<UserKeyBundle> {
    const { iv, data } = JSON.parse(encryptedPrivateKeyJson);
    const salt = base64ToBuf(keySaltBase64);
    const pinKey = await this.deriveKeyFromPin(pinCode, salt);

    const decryptedBuf = await getSubtle().decrypt(
      { name: "AES-GCM", iv: base64ToBuf(iv) },
      pinKey,
      base64ToBuf(data),
    );

    return JSON.parse(new TextDecoder().decode(decryptedBuf));
  }

  private async deriveKeyFromPin(
    pinCode: string,
    salt: Uint8Array<ArrayBuffer>,
  ): Promise<CryptoKey> {
    const baseKey = await getSubtle().importKey(
      "raw",
      new TextEncoder().encode(pinCode),
      "PBKDF2",
      false,
      ["deriveKey"],
    );

    return getSubtle().deriveKey(
      {
        name: "PBKDF2",
        salt,
        iterations: 100_000,
        hash: "SHA-256",
      },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  }

  // ------------------------------------------------------------------
  // 2. ПРИВАТНЫЕ ЧАТЫ (ECDH + AES-GCM)
  // ------------------------------------------------------------------

  async derivePrivateChatKey(
    myPrivateKeyOrJwk: JsonWebKey | CryptoKey,
    peerPublicKeyJson: string,
  ): Promise<CryptoKey> {
    const peerPublic: PublicKeyBundle = JSON.parse(peerPublicKeyJson);

    const privKey = isAnyCryptoKey(myPrivateKeyOrJwk)
      ? myPrivateKeyOrJwk
      : await getSubtle().importKey(
          "jwk",
          myPrivateKeyOrJwk,
          { name: "ECDH", namedCurve: "P-256" },
          false,
          ["deriveKey"],
        );

    const pubKey = await getSubtle().importKey(
      "jwk",
      peerPublic.ecdhPublicJwk,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );

    return getSubtle().deriveKey(
      { name: "ECDH", public: pubKey },
      privKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  }

  // ------------------------------------------------------------------
  // 3. ГРУППОВЫЕ ЧАТЫ (ГЕНЕРАЦИЯ И ОБМЕН КЛЮЧАМИ ГРУППЫ)
  // ------------------------------------------------------------------

  /**
   * Создает новый симметричный ключ для группы (вызывается при создании группы)
   */
  async generateGroupKey(): Promise<CryptoKey> {
    return getSubtle().generateKey({ name: "AES-GCM", length: 256 }, true, [
      "encrypt",
      "decrypt",
    ]);
  }

  /**
   * Шифрует ключ группы публичным RSA-ключом конкретного участника
   */
  async encryptGroupKeyForMember(
    groupKey: CryptoKey,
    memberPublicKeyJson: string,
  ): Promise<string> {
    const memberPublic: PublicKeyBundle = JSON.parse(memberPublicKeyJson);
    const rawGroupKey = await getSubtle().exportKey("raw", groupKey);

    const rsaPubKey = await getSubtle().importKey(
      "jwk",
      memberPublic.rsaPublicJwk,
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["encrypt"],
    );

    const encrypted = await getSubtle().encrypt(
      { name: "RSA-OAEP" },
      rsaPubKey,
      rawGroupKey,
    );
    return bufToBase64(encrypted);
  }

  /**
   * Расшифровывает ключ группы своим приватным RSA-ключом
   */
  async decryptGroupKey(
    encryptedGroupKeyBase64: string,
    myRsaPrivateKeyOrJwk: JsonWebKey | CryptoKey,
  ): Promise<CryptoKey> {
    const rsaPrivKey = isAnyCryptoKey(myRsaPrivateKeyOrJwk)
      ? myRsaPrivateKeyOrJwk
      : await getSubtle().importKey(
          "jwk",
          myRsaPrivateKeyOrJwk,
          { name: "RSA-OAEP", hash: "SHA-256" },
          false,
          ["decrypt"],
        );

    const rawGroupKey = await getSubtle().decrypt(
      { name: "RSA-OAEP" },
      rsaPrivKey,
      base64ToBuf(encryptedGroupKeyBase64),
    );

    return getSubtle().importKey(
      "raw",
      rawGroupKey,
      { name: "AES-GCM" },
      true,
      ["encrypt", "decrypt"],
    );
  }

  // ------------------------------------------------------------------
  // 4. ШИФРОВАНИЕ И РАСШИФРОВКА СООБЩЕНИЙ
  // ------------------------------------------------------------------

  async encryptMessage(
    plaintext: string,
    chatAesKey: CryptoKey,
  ): Promise<{ ciphertext: string; iv: string }> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(plaintext);

    const encrypted = await getSubtle().encrypt(
      { name: "AES-GCM", iv },
      chatAesKey,
      encoded,
    );

    return {
      ciphertext: bufToBase64(encrypted),
      iv: bufToBase64(iv),
    };
  }

  async decryptMessage(
    ciphertextBase64: string,
    ivBase64: string,
    chatAesKey: CryptoKey,
  ): Promise<string> {
    const decrypted = await getSubtle().decrypt(
      { name: "AES-GCM", iv: base64ToBuf(ivBase64) },
      chatAesKey,
      base64ToBuf(ciphertextBase64),
    );

    return new TextDecoder().decode(decrypted);
  }

  // ------------------------------------------------------------------
  // 5. ШИФРОВАНИЕ ФАЙЛОВ И СКРИНШОТОВ ПЕРЕД ОТПРАВКОЙ В S3
  // ------------------------------------------------------------------

  async encryptFile(fileInput: Blob | ArrayBuffer): Promise<{
    encryptedBlob: Blob;
    fileKeyBase64: string;
    fileIvBase64: string;
  }> {
    const arrayBuffer =
      fileInput instanceof ArrayBuffer
        ? fileInput
        : await fileInput.arrayBuffer();

    const fileKey = await getSubtle().generateKey(
      { name: "AES-GCM", length: 256 },
      true,
      ["encrypt", "decrypt"],
    );
    const iv = crypto.getRandomValues(new Uint8Array(12));

    const encryptedBuffer = await getSubtle().encrypt(
      { name: "AES-GCM", iv },
      fileKey,
      arrayBuffer,
    );

    const rawFileKey = await getSubtle().exportKey("raw", fileKey);

    return {
      encryptedBlob: new Blob([encryptedBuffer], {
        type: "application/octet-stream",
      }),
      fileKeyBase64: bufToBase64(rawFileKey),
      fileIvBase64: bufToBase64(iv),
    };
  }

  async decryptFile(
    encryptedBuffer: ArrayBuffer,
    fileKeyBase64: string,
    fileIvBase64: string,
    originalMimeType: string,
  ): Promise<Blob> {
    const fileKey = await getSubtle().importKey(
      "raw",
      base64ToBuf(fileKeyBase64),
      { name: "AES-GCM" },
      false,
      ["decrypt"],
    );

    const decryptedBuffer = await getSubtle().decrypt(
      { name: "AES-GCM", iv: base64ToBuf(fileIvBase64) },
      fileKey,
      encryptedBuffer,
    );

    return new Blob([decryptedBuffer], { type: originalMimeType });
  }
}
