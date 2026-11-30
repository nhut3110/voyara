import "server-only";
import crypto from "node:crypto";
import sharp, { type Metadata, type OutputInfo } from "sharp";

export const SERVER_UPLOAD_MAX_BYTES = 3 * 1024 * 1024; // 3 MiB
export const PROCESSED_IMAGE_MAX_BYTES = 2 * 1024 * 1024; // 2 MiB
export const PROCESSED_THUMB_MAX_BYTES = 100 * 1024; // 100 KiB
export const MAX_IMAGE_PIXELS = 20_000_000; // 20 MP
export const MAX_IMAGE_DIMENSION = 10_000;

const ALLOWED_INPUT_FORMATS = new Set(["jpeg", "png", "webp"]);

export interface ProcessedImageResult {
  imageBytes: Buffer;
  thumbBytes: Buffer;
  mimeType: "image/webp";
  width: number;
  height: number;
  sha256Hex: string;
}

function hasAllowedMagicSignature(buf: Buffer): boolean {
  if (buf.byteLength < 12) return false;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return true;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return true;
  }
  // WebP: "RIFF" .... "WEBP"
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return true;
  }
  return false;
}

export async function processUploadedImage(
  rawBytes: Buffer,
  _options?: { declaredMime?: string }
): Promise<ProcessedImageResult> {
  if (!Buffer.isBuffer(rawBytes) || rawBytes.byteLength === 0) {
    throw new Error("MEDIA_EMPTY_FILE");
  }
  if (rawBytes.byteLength > SERVER_UPLOAD_MAX_BYTES) {
    throw new Error("MEDIA_FILE_TOO_LARGE");
  }
  if (!hasAllowedMagicSignature(rawBytes)) {
    throw new Error("MEDIA_UNSUPPORTED_FORMAT");
  }

  let meta: Metadata;
  try {
    meta = await sharp(rawBytes, {
      limitInputPixels: MAX_IMAGE_PIXELS,
      failOn: "error",
      sequentialRead: true,
    }).metadata();
  } catch {
    throw new Error("MEDIA_UNSUPPORTED_FORMAT");
  }

  if (
    !meta.format ||
    !ALLOWED_INPUT_FORMATS.has(meta.format) ||
    !meta.width ||
    !meta.height
  ) {
    throw new Error("MEDIA_UNSUPPORTED_FORMAT");
  }
  if (
    meta.width > MAX_IMAGE_DIMENSION ||
    meta.height > MAX_IMAGE_DIMENSION ||
    meta.width * meta.height > MAX_IMAGE_PIXELS
  ) {
    throw new Error("MEDIA_DIMENSIONS_EXCEEDED");
  }
  // Reject animated WebP
  if ((meta.pages ?? 1) > 1) {
    throw new Error("MEDIA_ANIMATED_NOT_SUPPORTED");
  }

  // Auto-orient from EXIF, strip ALL EXIF/GPS/ICC metadata (sharp strips metadata by default unless keepMetadata is called)
  let quality = 82;
  let imageBytes: Buffer = Buffer.alloc(0);
  let outMeta: OutputInfo | null = null;

  while (quality >= 50) {
    const rendered = await sharp(rawBytes, {
      limitInputPixels: MAX_IMAGE_PIXELS,
      failOn: "error",
    })
      .rotate()
      .resize({
        width: 2048,
        height: 2048,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality })
      .toBuffer({ resolveWithObject: true });

    imageBytes = rendered.data;
    outMeta = rendered.info;
    if (imageBytes.byteLength <= PROCESSED_IMAGE_MAX_BYTES) {
      break;
    }
    quality -= 12;
  }

  if (!outMeta || imageBytes.byteLength > PROCESSED_IMAGE_MAX_BYTES) {
    throw new Error("MEDIA_REENCODE_BUDGET_EXCEEDED");
  }

  let thumbQuality = 76;
  let thumbBytes: Buffer = Buffer.alloc(0);
  while (thumbQuality >= 40) {
    thumbBytes = await sharp(imageBytes, {
      limitInputPixels: MAX_IMAGE_PIXELS,
    })
      .resize({
        width: 320,
        height: 320,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: thumbQuality })
      .toBuffer();

    if (thumbBytes.byteLength <= PROCESSED_THUMB_MAX_BYTES) {
      break;
    }
    thumbQuality -= 12;
  }

  if (thumbBytes.byteLength > PROCESSED_THUMB_MAX_BYTES) {
    throw new Error("MEDIA_THUMBNAIL_BUDGET_EXCEEDED");
  }

  const sha256Hex = crypto
    .createHash("sha256")
    .update(imageBytes)
    .digest("hex");

  return {
    imageBytes,
    thumbBytes,
    mimeType: "image/webp",
    width: outMeta.width,
    height: outMeta.height,
    sha256Hex,
  };
}
