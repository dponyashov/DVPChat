import * as SecureStore from "expo-secure-store";
import { type UserKeyBundle } from "@chat/core";

export class MobileKeyStorageService {
  private getKeyName(userId: string) {
    return `ec_keys_${userId}`;
  }

  async saveKeys(
    userId: string,
    bundle: UserKeyBundle,
  ): Promise<UserKeyBundle> {
    await SecureStore.setItemAsync(
      this.getKeyName(userId),
      JSON.stringify(bundle),
      {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      },
    );
    return bundle;
  }

  async loadKeys(userId: string): Promise<UserKeyBundle | null> {
    const raw = await SecureStore.getItemAsync(this.getKeyName(userId));
    return raw ? JSON.parse(raw) : null;
  }

  async clearKeys(userId: string): Promise<void> {
    await SecureStore.deleteItemAsync(this.getKeyName(userId));
  }
}
