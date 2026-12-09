import React, { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

export interface PreviewImageEvent {
  src: string;
  title?: string;
}

const PREVIEW_EVENT_NAME = "ec:preview-image";

export function openImagePreview(src: string, title?: string) {
  window.dispatchEvent(
    new CustomEvent<PreviewImageEvent>(PREVIEW_EVENT_NAME, {
      detail: { src, title },
    }),
  );
}

export const ImageLightboxHost: React.FC = () => {
  const [preview, setPreview] = useState<PreviewImageEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      const custom = e as CustomEvent<PreviewImageEvent>;
      if (custom.detail?.src) {
        setPreview(custom.detail);
      }
    };
    window.addEventListener(PREVIEW_EVENT_NAME, handler);
    return () => window.removeEventListener(PREVIEW_EVENT_NAME, handler);
  }, []);

  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview]);

  if (!preview) return null;

  return (
    <div
      className="ec-modal-overlay"
      style={{ background: "rgba(0, 0, 0, 0.85)", zIndex: 1000 }}
      onClick={() => setPreview(null)}
    >
      <div
        style={{
          maxWidth: "90vw",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            color: "#ffffff",
            gap: 16,
          }}
        >
          <span style={{ fontSize: 14, fontWeight: 500 }}>
            {preview.title || ""}
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <a
              href={preview.src}
              download={preview.title || "image.png"}
              style={{
                color: "#ffffff",
                background: "rgba(255,255,255,0.15)",
                borderRadius: 6,
                padding: 6,
                display: "inline-flex",
              }}
            >
              <Download size={18} />
            </a>
            <button
              type="button"
              onClick={() => setPreview(null)}
              style={{
                color: "#ffffff",
                background: "rgba(255,255,255,0.15)",
                border: "none",
                borderRadius: 6,
                padding: 6,
                cursor: "pointer",
                display: "inline-flex",
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <img
          src={preview.src}
          alt={preview.title || "preview"}
          style={{
            maxWidth: "90vw",
            maxHeight: "82vh",
            objectFit: "contain",
            borderRadius: 8,
          }}
        />
      </div>
    </div>
  );
};
