export type TokenProvider = () => Promise<string | null>;

export class ChatApiClient {
  private readonly baseUrl: string;
  private readonly getToken: TokenProvider;

  constructor(baseUrl: string, getToken: TokenProvider) {
    this.baseUrl = baseUrl;
    this.getToken = getToken;
  }

  async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const token = await this.getToken();
    const headers = new Headers(options.headers);
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    if (!(options.body instanceof Blob) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      ...options,
      headers,
      credentials: "include", // Передача HttpOnly refresh-cookie
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `HTTP Error ${res.status}`);
    }

    return res.json();
  }

  // Полный цикл загрузки зашифрованного файла или скриншота в S3
  async uploadEncryptedBlob(encryptedBlob: Blob): Promise<string> {
    const { uploadUrl, objectKey } = await this.request<{
      uploadUrl: string;
      objectKey: string;
    }>("/api/files/upload-url", {
      method: "POST",
      body: JSON.stringify({
        contentType: "application/octet-stream",
        sizeBytes: encryptedBlob.size,
      }),
    });

    const uploadRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: encryptedBlob,
    });

    if (!uploadRes.ok) {
      throw new Error("Failed to upload file to storage");
    }

    return objectKey;
  }

  async uploadAvatar(file: File): Promise<string> {
    const { uploadUrl, objectKey } = await this.request<{
      uploadUrl: string;
      objectKey: string;
    }>("/api/files/avatar-upload-url", {
      method: "POST",
      body: JSON.stringify({
        contentType: file.type,
        sizeBytes: file.size,
      }),
    });

    const uploadRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
    });

    if (!uploadRes.ok) {
      throw new Error("Failed to upload avatar");
    }

    return objectKey;
  }
}
