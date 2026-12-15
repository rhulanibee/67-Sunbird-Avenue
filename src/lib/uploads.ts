import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { ALLOWED_IMAGE_TYPES, MAX_UPLOAD_BYTES } from "@/lib/constants";

const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

export type SavedUpload = {
  url: string;
  fileName: string;
  size: number;
  mimeType: string;
};

export class UploadError extends Error {
  status = 400;
}

/** Verify magic bytes so disguised files are rejected. */
function detectImageMime(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) return "image/png";
  // GIF: 47 49 46 38
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return "image/gif";
  // WEBP: RIFF....WEBP
  if (
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
  ) return "image/webp";
  return null;
}

/**
 * Validate and store an uploaded image in /public/uploads.
 * Returns the public URL (/uploads/<file>).
 */
export async function saveUploadedImage(file: File): Promise<SavedUpload> {
  if (!(file instanceof File) || file.size === 0) {
    throw new UploadError("Please choose an image to upload.");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new UploadError(`Image is too large — maximum size is ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB.`);
  }

  const declared = (file.type || "").toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());
  const detected = detectImageMime(buffer);

  if (!detected || !ALLOWED_IMAGE_TYPES[detected]) {
    throw new UploadError("Only JPG, PNG, WEBP or GIF images are allowed.");
  }
  if (declared && declared !== "image/jpg" && ALLOWED_IMAGE_TYPES[declared] && declared !== detected) {
    throw new UploadError("The file content does not match its image type.");
  }

  const ext = ALLOWED_IMAGE_TYPES[detected]!;
  const fileName = `${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;

  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, fileName), buffer);

  return { url: `/uploads/${fileName}`, fileName, size: file.size, mimeType: detected };
}
