"use client";

const MAX_ORIGINAL_BYTES = 10 * 1024 * 1024; // 10 MiB
const TARGET_UPLOAD_MAX_BYTES = 2.9 * 1024 * 1024; // Stay safely below 3 MiB server limit

/**
 * Prepares a user-selected camera/gallery photo up to 10 MiB on the client
 * down to <= 3 MiB WebP/JPEG so uploads succeed cleanly under Vercel's 4.5 MB body limit.
 * Server still decodes, validates, strips EXIF/GPS, and reencodes independently.
 */
export async function prepareImageForUpload(file: File): Promise<File> {
  const lowerName = file.name.toLowerCase();
  if (
    lowerName.endsWith(".heic") ||
    lowerName.endsWith(".heif") ||
    file.type === "image/heic" ||
    file.type === "image/heif"
  ) {
    throw new Error(
      "Định dạng HEIC/HEIF chưa được hỗ trợ trực tiếp. Vui lòng chọn ảnh JPEG/PNG hoặc chụp trực tiếp bằng trình duyệt."
    );
  }

  if (file.size > MAX_ORIGINAL_BYTES) {
    throw new Error(
      "Ảnh gốc vượt quá 10 MiB. Vui lòng chọn hoặc chụp ảnh nhỏ hơn."
    );
  }

  if (
    file.size <= TARGET_UPLOAD_MAX_BYTES &&
    ["image/jpeg", "image/png", "image/webp"].includes(file.type)
  ) {
    return file;
  }

  const bitmap = await createImageBitmap(file);
  try {
    const maxSide = 2048;
    const scale = Math.min(
      1,
      maxSide / Math.max(bitmap.width, bitmap.height)
    );
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Không thể xử lý ảnh trên trình duyệt này.");
    }
    ctx.drawImage(bitmap, 0, 0, width, height);

    for (const quality of [0.85, 0.72, 0.58]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", quality)
      );
      if (blob && blob.size <= TARGET_UPLOAD_MAX_BYTES) {
        return new File([blob], "photo.webp", { type: "image/webp" });
      }
    }

    throw new Error(
      "Ảnh sau nén vẫn lớn hơn 3 MiB. Vui lòng chọn ảnh có độ phân giải nhỏ hơn."
    );
  } finally {
    bitmap.close();
  }
}
