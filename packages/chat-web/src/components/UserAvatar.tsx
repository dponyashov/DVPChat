import React, { useEffect, useState } from "react";
import { ChatApiClient } from "../services/api.client";

interface UserAvatarProps {
  displayName: string;
  avatarUrl?: string | null;
  apiClient: ChatApiClient;
  size?: number;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  displayName,
  avatarUrl,
  apiClient,
  size = 36,
}) => {
  const [imgSrc, setImgSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!avatarUrl) {
      setImgSrc(null);
      return;
    }
    if (avatarUrl.startsWith("http")) {
      setImgSrc(avatarUrl);
      return;
    }

    apiClient
      .request<{ downloadUrl: string }>(
        `/api/files/download-url?key=${encodeURIComponent(avatarUrl)}`,
      )
      .then((res) => !cancelled && setImgSrc(res.downloadUrl))
      .catch(() => !cancelled && setImgSrc(null));

    return () => {
      cancelled = true;
    };
  }, [avatarUrl, apiClient]);

  const initials = displayName.slice(0, 2).toUpperCase();

  return imgSrc ? (
    <img
      src={imgSrc}
      alt={displayName}
      className="ec-avatar-img"
      style={{ width: size, height: size }}
    />
  ) : (
    <div
      className="ec-avatar-fallback"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {initials}
    </div>
  );
};
