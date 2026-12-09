import "server-only";

import { del, get, put } from "@vercel/blob";
import sharp from "sharp";
import { isItemPhotoType, maxPhotoBytes } from "@/lib/item-photo";

export class ItemPhotoError extends Error {}

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const jpegSignature = Buffer.from([255, 216, 255]);

function photoToken() {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) throw new ItemPhotoError("Private photo storage isn’t configured. You can save the item without a photo.");
  return token;
}

export async function prepareItemPhoto(file: File) {
  if (!file.size || file.size > maxPhotoBytes) {
    throw new ItemPhotoError("Choose a JPEG or PNG photo up to 4 MB.");
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const isPng = bytes.subarray(0, 8).equals(pngSignature);
  const isJpeg = bytes.subarray(0, 3).equals(jpegSignature);
  if (!isPng && !isJpeg) throw new ItemPhotoError("The selected file isn’t a JPEG or PNG photo.");

  const contentType = isPng ? "image/png" : "image/jpeg";
  if (file.type && file.type !== contentType) throw new ItemPhotoError("The file type doesn’t match the photo.");

  try {
    // Decoding rejects corrupt images. Re-encoding removes embedded metadata.
    const image = sharp(bytes, { limitInputPixels: 40_000_000 })
      .autoOrient()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true });
    const body = await (isPng ? image.png() : image.jpeg({ quality: 88 })).toBuffer();
    return { body, contentType };
  } catch {
    throw new ItemPhotoError("This photo couldn’t be read. Choose another JPEG or PNG.");
  }
}

export async function uploadItemPhoto(pathname: string, photo: Awaited<ReturnType<typeof prepareItemPhoto>>) {
  const token = photoToken();
  try {
    await put(pathname, photo.body, {
      access: "private",
      token,
      contentType: photo.contentType,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
      abortSignal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ItemPhotoError("The photo couldn’t upload. Try again or save without it.");
  }
}

export async function deleteItemPhoto(pathname: string) {
  await del(pathname, { token: photoToken(), abortSignal: AbortSignal.timeout(5_000) });
}

export async function readItemPhoto(pathname: string) {
  if (!/^found-items\/[0-9a-f]{64}$/.test(pathname)) return null;
  const result = await get(pathname, {
    access: "private",
    token: photoToken(),
    useCache: false,
    abortSignal: AbortSignal.timeout(12_000),
  });
  if (!result || result.statusCode !== 200) return null;
  if (!isItemPhotoType(result.blob.contentType)) {
    await result.stream.cancel();
    return null;
  }
  return { stream: result.stream, contentType: result.blob.contentType };
}
