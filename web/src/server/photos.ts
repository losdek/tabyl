import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp, { type Metadata, type Sharp } from "sharp";
import { and, isNull, lt } from "drizzle-orm";
import type { DB } from "@/db/client";
import { adPhotos } from "@/db/schema";
import { PHOTO_WIDTHS } from "@/domain/photo-sizes";
import { shortId } from "@/lib/ids";

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export const storageRoot = () => process.env.TABYL_STORAGE_DIR ?? path.join(process.cwd(), "storage");
const photoDir = (id: string) => path.join(storageRoot(), "photos", id.slice(0, 2), id);

export class PhotoError extends Error {}

/** 64-bit difference hash: near-identical photos get near-identical hashes. */
async function dHash(img: Sharp): Promise<string> {
  const { data } = await img.clone().greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  let bits = 0n;
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) bits = (bits << 1n) | (data[y * 9 + x] > data[y * 9 + x + 1] ? 1n : 0n);
  return bits.toString(16).padStart(16, "0");
}

/**
 * Store one uploaded photo: auto-rotate by EXIF, strip all metadata (location!),
 * write responsive AVIF + WebP variants and a blurred 16 px placeholder.
 */
export async function saveUpload(db: DB, userId: string, input: Buffer) {
  if (input.byteLength > MAX_UPLOAD_BYTES) throw new PhotoError("Фото больше 15 МБ");
  let meta: Metadata;
  try {
    meta = await sharp(input).metadata();
  } catch {
    throw new PhotoError("Это не похоже на фото");
  }
  if (!meta.format || !["jpeg", "png", "webp", "heif", "avif", "gif", "tiff"].includes(meta.format))
    throw new PhotoError("Поддерживаются JPEG, PNG, WebP и HEIC");
  const base = sharp(input, { failOn: "none" }).rotate();
  const { width = 0, height = 0 } = await base.clone().toBuffer({ resolveWithObject: true }).then((r) => r.info);
  if (width < 200 || height < 200) throw new PhotoError("Фото слишком маленькое");

  const id = shortId(14);
  const dir = photoDir(id);
  await mkdir(dir, { recursive: true });
  const encoded = new Map<number, Promise<[Buffer, Buffer]>>();
  await Promise.all(
    PHOTO_WIDTHS.map(async (size) => {
      // Sizes above the source width share the same encoding.
      const outputWidth = Math.min(size, width);
      let variants = encoded.get(outputWidth);
      if (!variants) {
        const resized = base.clone().resize({ width: outputWidth, withoutEnlargement: true });
        variants = Promise.all([
          resized.clone().webp({ quality: 74 }).toBuffer(),
          resized.clone().avif({ quality: 52, effort: 2 }).toBuffer(),
        ]);
        encoded.set(outputWidth, variants);
      }
      const [webp, avif] = await variants;
      await Promise.all([
        writeFile(path.join(dir, `${size}.webp`), webp),
        writeFile(path.join(dir, `${size}.avif`), avif),
      ]);
    }),
  );
  const tiny = await base.clone().resize(16).webp({ quality: 40 }).toBuffer();
  const [row] = await db
    .insert(adPhotos)
    .values({
      id,
      userId,
      width,
      height,
      blur: `data:image/webp;base64,${tiny.toString("base64")}`,
      phash: await dHash(base),
    })
    .returning();
  return row;
}

export async function readPhotoFile(id: string, file: string): Promise<Buffer | null> {
  const variant = /^(320|640|768|960|1280)\.(webp|avif)$/.exec(file);
  if (!/^[a-z0-9]{14}$/.test(id) || !variant) return null;
  const dir = photoDir(id);
  const [, width, ext] = variant;
  // Older uploads can use the next larger variant without losing detail.
  const widths = width === "768" ? ["768", "960", "1280"] : width === "960" ? ["960", "1280"] : [width];
  for (const candidate of widths) {
    const photo = await readFile(path.join(dir, `${candidate}.${ext}`)).catch(() => null);
    if (photo) return photo;
  }
  return null;
}

/** Forget photos uploaded but never attached to an ad within a day. */
export async function sweepOrphans(db: DB, now = new Date()) {
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const rows = await db
    .delete(adPhotos)
    .where(and(isNull(adPhotos.adId), lt(adPhotos.createdAt, dayAgo)))
    .returning({ id: adPhotos.id });
  return rows.length;
}

