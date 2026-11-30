"use client";

import * as React from "react";
import { Camera, ImagePlus, Loader2, Trash2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { prepareImageForUpload } from "@/lib/client-image-prep";
import { apiFetch } from "@/lib/api-client";

interface UploadedAttachmentInfo {
  id: string;
  width: number;
  height: number;
}

interface ImageCaptureFieldProps {
  spaceId: string;
  purpose?: "expense_memory" | "space_cover";
  attachmentId: string | null;
  onChange: (attachmentId: string | null) => void;
  onSaveWithoutPhotoRequested?: () => void;
  disabled?: boolean;
}

export function ImageCaptureField({
  spaceId,
  purpose = "expense_memory",
  attachmentId,
  onChange,
  onSaveWithoutPhotoRequested,
  disabled,
}: ImageCaptureFieldProps) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const cameraInputRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);

  const handleSelectedFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setUploadError(null);

    try {
      const prepared = await prepareImageForUpload(file);
      const fd = new FormData();
      fd.append("file", prepared);
      fd.append("purpose", purpose);

      const uploaded = await apiFetch<UploadedAttachmentInfo>(
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/attachments`,
        {
          method: "POST",
          body: fd,
        }
      );
      onChange(uploaded.id);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : "Không thể tải ảnh lên lúc này."
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      <Label className="text-sm font-medium text-foreground">
        {purpose === "space_cover"
          ? "Ảnh bìa chuyến đi (tùy chọn)"
          : "Ảnh kỷ niệm / hóa đơn (tùy chọn)"}
      </Label>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="visually-hidden"
        tabIndex={-1}
        onChange={(e) => void handleSelectedFile(e.target.files?.[0])}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="visually-hidden"
        tabIndex={-1}
        onChange={(e) => void handleSelectedFile(e.target.files?.[0])}
      />

      {attachmentId ? (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
          <img
            src={`/api/v1/spaces/${encodeURIComponent(spaceId)}/attachments/${encodeURIComponent(attachmentId)}/thumbnail`}
            alt="Ảnh đã đính kèm"
            width={72}
            height={72}
            className="size-18 shrink-0 rounded-lg border border-border object-cover"
          />
          <div className="flex flex-1 flex-col gap-1">
            <span className="text-sm font-medium text-foreground">
              Đã xử lý & xóa EXIF/GPS riêng tư
            </span>
            <span className="text-xs text-muted-foreground">
              Lưu trong kho ảnh riêng tư của space
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={disabled || uploading}
            aria-label="Gỡ ảnh đính kèm"
            onClick={() => onChange(null)}
            className="size-11 text-destructive"
          >
            <Trash2 className="size-5" aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={disabled || uploading}
            onClick={() => cameraInputRef.current?.click()}
            className="min-h-11 gap-2 border-input bg-card"
          >
            {uploading ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Camera className="size-4" aria-hidden="true" />
            )}
            <span>Chụp ảnh</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={disabled || uploading}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-11 gap-2 border-input bg-card"
          >
            <ImagePlus className="size-4" aria-hidden="true" />
            <span>Chọn từ thư viện</span>
          </Button>
        </div>
      )}

      {uploadError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Tải ảnh chưa hoàn tất</AlertTitle>
          <AlertDescription className="mt-1 flex flex-col gap-2">
            <span>{uploadError}</span>
            {onSaveWithoutPhotoRequested && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setUploadError(null);
                  onSaveWithoutPhotoRequested();
                }}
                className="min-h-11 w-fit"
              >
                Lưu khoản chi, thêm ảnh sau
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
