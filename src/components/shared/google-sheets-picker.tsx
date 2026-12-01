"use client";

import * as React from "react";
import { FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAppLocale } from "@/i18n/client";
import { apiFetch } from "@/lib/api-client";

type PickerResult = {
  action?: string;
  docs?: Array<{ id?: string; name?: string; mimeType?: string }>;
};
type PickerView = { setMimeTypes(value: string): PickerView };
type PickerBuilder = {
  addView(view: PickerView): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setAppId(id: string): PickerBuilder;
  setOrigin(origin: string): PickerBuilder;
  setCallback(callback: (result: PickerResult) => void): PickerBuilder;
  build(): { setVisible(visible: boolean): void };
};
type PickerWindow = Window & {
  gapi?: {
    load(
      name: string,
      options: {
        callback: () => void;
        onerror: () => void;
        timeout: number;
        ontimeout: () => void;
      }
    ): void;
  };
  google?: {
    picker?: {
      DocsView: new () => PickerView;
      PickerBuilder: new () => PickerBuilder;
    };
  };
};

let pickerLoader: Promise<void> | undefined;
function loadPicker(isEn: boolean): Promise<void> {
  if (pickerLoader) return pickerLoader;
  const errLoad = isEn
    ? "Unable to load Google Picker."
    : "Không thể tải Google Picker.";
  pickerLoader = new Promise<void>((resolve, reject) => {
    const root = window as PickerWindow;
    const initialize = () => {
      if (!root.gapi) {
        reject(new Error(errLoad));
        return;
      }
      root.gapi.load("picker", {
        callback: resolve,
        onerror: () => reject(new Error(errLoad)),
        timeout: 10000,
        ontimeout: () =>
          reject(
            new Error(
              isEn
                ? "Google Picker timed out."
                : "Google Picker mất quá nhiều thời gian."
            )
          ),
      });
    };
    if (root.gapi) {
      initialize();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://apis.google.com/js/api.js";
    script.async = true;
    script.onload = initialize;
    script.onerror = () => reject(new Error(errLoad));
    document.head.appendChild(script);
  }).catch((error) => {
    pickerLoader = undefined;
    throw error;
  });
  return pickerLoader;
}

export function GoogleSheetsPicker({
  spaceId,
  disabled,
  onSelected,
}: {
  spaceId: string;
  disabled?: boolean;
  onSelected: (file: { id: string; name: string }) => Promise<void>;
}) {
  const locale = useAppLocale();
  const isEn = locale === "en";
  const [busy, setBusy] = React.useState(false);

  async function openPicker() {
    if (busy) return;
    setBusy(true);
    try {
      const grant = await apiFetch<{
        picker_access_token: string;
        picker_api_key: string;
        picker_app_id: string;
      }>(
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/integrations/google-sheets/picker-token`,
        { method: "POST" }
      );
      if (!grant.picker_api_key || !grant.picker_app_id) {
        throw new Error(
          isEn
            ? "Spreadsheet picker is not configured."
            : "Chọn bảng tính hiện chưa được cấu hình."
        );
      }
      await loadPicker(isEn);
      const picker = (window as PickerWindow).google?.picker;
      if (!picker) {
        throw new Error(
          isEn ? "Unable to open Google Picker." : "Không thể mở Google Picker."
        );
      }
      const view = new picker.DocsView().setMimeTypes(
        "application/vnd.google-apps.spreadsheet"
      );
      await new Promise<void>((resolve, reject) => {
        new picker.PickerBuilder()
          .addView(view)
          .setOAuthToken(grant.picker_access_token)
          .setDeveloperKey(grant.picker_api_key)
          .setAppId(grant.picker_app_id)
          .setOrigin(window.location.origin)
          .setCallback((result) => {
            if (result.action === "cancel") {
              resolve();
              return;
            }
            if (result.action !== "picked") return;
            const file = result.docs?.[0];
            if (
              !file?.id ||
              (file.mimeType &&
                file.mimeType !== "application/vnd.google-apps.spreadsheet")
            ) {
              reject(
                new Error(
                  isEn
                    ? "Please select a valid Google Spreadsheet."
                    : "Vui lòng chọn một bảng tính Google hợp lệ."
                )
              );
              return;
            }
            void onSelected({
              id: file.id,
              name: file.name ?? "Google Sheets",
            }).then(resolve, reject);
          })
          .build()
          .setVisible(true);
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : isEn
            ? "Unable to select spreadsheet."
            : "Không thể chọn bảng tính."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      disabled={disabled || busy}
      onClick={() => void openPicker()}
      className="rounded-full"
    >
      <FileSpreadsheet aria-hidden="true" />
      {busy
        ? isEn
          ? "Opening…"
          : "Đang mở…"
        : isEn
          ? "Choose existing spreadsheet"
          : "Chọn bảng tính có sẵn"}
    </Button>
  );
}
