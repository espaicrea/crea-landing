import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { DomainError } from "./types";
export const mediaPath = (id: string) =>
  path.join(
    process.env.UPLOAD_DIR || path.join(process.cwd(), "data", "uploads"),
    `${id}.jpg`,
  );
export async function prepareImages(files: File[], alt: string, kind: "photo" | "avatar" = "photo") {
  if (files.length > 6) throw new DomainError("tooManyImages");
  const images: { id: string; alt: string; bytes: Buffer }[] = [];
  for (const file of files) {
    if (
      file.size > 5 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    )
      throw new DomainError("imageError");
    try {
      const input = Buffer.from(await file.arrayBuffer());
      const image = sharp(input, {
        limitInputPixels: 24000000,
        animated: false,
      });
      const meta = await image.metadata();
      if (!["jpeg", "png", "webp"].includes(meta.format || ""))
        throw new Error("Unsupported format");
      const bytes = await image
        .rotate()
        .resize(kind === "avatar" ? { width: 512, height: 512, fit: "cover" } : {
          width: 2000,
          height: 2000,
          fit: "inside",
          withoutEnlargement: true,
        })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 85 })
        .toBuffer();
      images.push({
        id: randomUUID(),
        alt: alt.trim().slice(0, 300) || "Project progress",
        bytes,
      });
    } catch {
      throw new DomainError("imageError");
    }
  }
  return images;
}
export async function writeImages(
  images: Awaited<ReturnType<typeof prepareImages>>,
) {
  await mkdir(path.dirname(mediaPath("placeholder")), { recursive: true });
  for (const image of images)
    await writeFile(mediaPath(image.id), image.bytes, {
      flag: "wx",
      mode: 0o600,
    });
}
export async function discardImages(ids: string[]) {
  await Promise.all(
    ids.map((id) => unlink(mediaPath(id)).catch(() => undefined)),
  );
}
