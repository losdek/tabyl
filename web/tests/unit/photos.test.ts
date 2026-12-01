import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import sharp from "sharp";
import { users } from "@/db/schema";
import { readPhotoFile, saveUpload } from "@/server/photos";
import { freshDb } from "./helpers";

test("intermediate photo sizes are generated and fall back to larger files for older uploads", async () => {
  const storage = await mkdtemp(path.join(tmpdir(), "tabyl-photo-"));
  vi.stubEnv("TABYL_STORAGE_DIR", storage);
  try {
    const db = await freshDb();
    await db.insert(users).values({ id: "seller", phone: "+996700123456" });
    const image = await sharp({
      create: { width: 1440, height: 1080, channels: 3, background: "#d9af73" },
    }).png().toBuffer();
    const { id } = await saveUpload(db, "seller", image);
    for (const ext of ["avif", "webp"]) {
      const medium = `768.${ext}`;
      const larger = `960.${ext}`;
      const mediumVariant = await readPhotoFile(id, medium);
      const largerVariant = await readPhotoFile(id, larger);
      expect((await sharp(mediumVariant!).metadata()).width).toBe(768);
      expect((await sharp(largerVariant!).metadata()).width).toBe(960);

      const dir = path.join(storage, "photos", id.slice(0, 2), id);
      await rm(path.join(dir, medium));
      expect(await readPhotoFile(id, medium)).toEqual(largerVariant);

      await rm(path.join(dir, larger));
      const legacy = await readPhotoFile(id, `1280.${ext}`);
      expect(legacy).not.toBeNull();
      expect(await readPhotoFile(id, larger)).toEqual(legacy);
      expect(await readPhotoFile(id, medium)).toEqual(legacy);
    }

    const smallImage = await sharp(image).resize({ width: 500 }).png().toBuffer();
    const { id: smallId } = await saveUpload(db, "seller", smallImage);
    const smallCover = await readPhotoFile(smallId, "640.avif");
    expect((await sharp(smallCover!).metadata()).width).toBe(500);
    expect(await readPhotoFile(smallId, "768.avif")).toEqual(smallCover);
    expect(await readPhotoFile(smallId, "1280.avif")).toEqual(smallCover);
  } finally {
    vi.unstubAllEnvs();
    await rm(storage, { recursive: true, force: true });
  }
});
