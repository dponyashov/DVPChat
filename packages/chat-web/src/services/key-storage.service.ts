import { type UserKeyBundle } from "@chat/core";

const DB_NAME = "enterprise-chat-keystore";
const STORE_NAME = "keys";

export interface StoredCryptoKeys {
  ecdhPrivateKey: CryptoKey;
  rsaPrivateKey: CryptoKey;
}

export class KeyStorageService {
  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
          request.result.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Импортирует JWK-ключи в неэкспортируемые CryptoKey (extractable = false)
   * и сохраняет их в IndexedDB браузера.
   */
  async saveKeys(
    userId: string,
    bundle: UserKeyBundle,
  ): Promise<StoredCryptoKeys> {
    const ecdhPrivateKey = await crypto.subtle.importKey(
      "jwk",
      bundle.ecdhPrivateJwk,
      { name: "ECDH", namedCurve: "P-256" },
      false, // <-- Запрещаем экспорт ключа из браузера (защита от XSS)
      ["deriveKey"],
    );

    const rsaPrivateKey = await crypto.subtle.importKey(
      "jwk",
      bundle.rsaPrivateJwk,
      { name: "RSA-OAEP", hash: "SHA-256" },
      false, // <-- Запрещаем экспорт ключа из браузера
      ["decrypt"],
    );

    const stored: StoredCryptoKeys = { ecdhPrivateKey, rsaPrivateKey };
    const db = await this.openDb();

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(stored, userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return stored;
  }

  /**
   * Загружает сохраненные ключи из IndexedDB при открытии страницы
   */
  async loadKeys(userId: string): Promise<StoredCryptoKeys | null> {
    try {
      const db = await this.openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(userId);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  }

  /**
   * Удаляет ключи из браузера (при нажатии "Заблокировать чат" или выходе из аккаунта)
   */
  async clearKeys(userId: string): Promise<void> {
    const db = await this.openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}
