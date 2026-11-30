import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { processUploadedImage } from "@/server/media/processor";

describe("Private media raster validation & EXIF stripping (MEDIA-01..04)", () => {
  it("rejects spoofed SVG or arbitrary binary bytes disguised as JPEG", async () => {
    const spoofedSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      "utf-8"
    );
    await expect(
      processUploadedImage(spoofedSvg, { declaredMime: "image/jpeg" })
    ).rejects.toThrowError(/MEDIA_UNSUPPORTED_FORMAT/);

    const randomBytes = Buffer.from([0x00, 0x01, 0x02, 0x03, 0x04]);
    await expect(
      processUploadedImage(randomBytes, { declaredMime: "image/png" })
    ).rejects.toThrowError(/MEDIA_UNSUPPORTED_FORMAT/);
  });

  it("rejects uploads exceeding the 3MiB server ceiling", async () => {
    const oversized = Buffer.alloc(3 * 1024 * 1024 + 1, 0xff);
    await expect(
      processUploadedImage(oversized, { declaredMime: "image/jpeg" })
    ).rejects.toThrowError(/MEDIA_FILE_TOO_LARGE/);
  });

  it("reencodes valid raster JPEG, strips EXIF metadata, and produces bounded main + 320px thumbnail WebP", async () => {
    const sourceJpeg = await sharp({
      create: {
        width: 800,
        height: 600,
        channels: 3,
        background: { r: 23, g: 107, b: 99 },
      },
    })
      .withExif({
        IFD0: { Make: "VoyaraTestCamera", Software: "GPS-Test" },
      })
      .jpeg({ quality: 90 })
      .toBuffer();

    const processed = await processUploadedImage(sourceJpeg, {
      declaredMime: "image/jpeg",
    });

    expect(processed.mimeType).toBe("image/webp");
    expect(processed.width).toBe(800);
    expect(processed.height).toBe(600);
    expect(processed.imageBytes.byteLength).toBeLessThanOrEqual(2 * 1024 * 1024);
    expect(processed.thumbBytes.byteLength).toBeLessThanOrEqual(100 * 1024);

    const outMeta = await sharp(processed.imageBytes).metadata();
    expect(outMeta.format).toBe("webp");
    expect(outMeta.exif).toBeUndefined();

    const thumbMeta = await sharp(processed.thumbBytes).metadata();
    expect(Math.max(thumbMeta.width ?? 0, thumbMeta.height ?? 0)).toBe(320);
  });
});
