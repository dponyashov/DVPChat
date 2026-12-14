import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, X } from "lucide-react";

interface DialogRequest {
  type: "confirm" | "alert";
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  resolve: (result: boolean) => void;
}

const DIALOG_EVENT = "ec:custom-dialog";

export function showConfirmDialog(options: {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    window.dispatchEvent(
      new CustomEvent<DialogRequest>(DIALOG_EVENT, {
        detail: { type: "confirm", ...options, resolve },
      }),
    );
  });
}

export function showAlertDialog(
  message: string,
  title?: string,
): Promise<void> {
  return new Promise((resolve) => {
    window.dispatchEvent(
      new CustomEvent<DialogRequest>(DIALOG_EVENT, {
        detail: {
          type: "alert",
          title,
          message,
          resolve: () => resolve(),
        },
      }),
    );
  });
}

export const ConfirmModalHost: React.FC = () => {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<DialogRequest | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      const custom = e as CustomEvent<DialogRequest>;
      if (custom.detail) setDialog(custom.detail);
    };
    window.addEventListener(DIALOG_EVENT, handler);
    return () => window.removeEventListener(DIALOG_EVENT, handler);
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        dialog.resolve(false);
        setDialog(null);
      } else if (e.key === "Enter") {
        e.preventDefault();
        dialog.resolve(true);
        setDialog(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog]);

  if (!dialog) return null;

  const closeWith = (result: boolean) => {
    dialog.resolve(result);
    setDialog(null);
  };

  return (
    <div
      className="ec-modal-overlay ec-dialog-overlay"
      onClick={() => closeWith(false)}
    >
      <div
        className="ec-modal ec-dialog-box"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal-header">
          <div className="ec-row">
            <AlertCircle
              size={18}
              color={dialog.danger ? "#dc2626" : "#2563eb"}
            />
            <strong>
              {dialog.title ||
                (dialog.type === "confirm"
                  ? t("common.confirmTitle", "Подтверждение")
                  : t("common.noticeTitle", "Уведомление"))}
            </strong>
          </div>
          <button
            type="button"
            className="ec-btn-icon"
            onClick={() => closeWith(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="ec-dialog-message">{dialog.message}</div>

        <div className="ec-row ec-dialog-actions">
          {dialog.type === "confirm" && (
            <button
              type="button"
              className="ec-btn-secondary"
              onClick={() => closeWith(false)}
            >
              {dialog.cancelText || t("common.cancel", "Отмена")}
            </button>
          )}
          <button
            type="button"
            className={dialog.danger ? "ec-btn-danger" : "ec-btn-primary"}
            onClick={() => closeWith(true)}
          >
            {dialog.confirmText ||
              (dialog.type === "confirm"
                ? t("common.confirm", "Подтвердить")
                : t("common.ok", "ОК"))}
          </button>
        </div>
      </div>
    </div>
  );
};
