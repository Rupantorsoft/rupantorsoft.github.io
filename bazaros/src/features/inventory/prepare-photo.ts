import { PRODUCT_PHOTO_TYPES } from "@/lib/product-photos";

const MAX_SIDE = 800;

/**
 * Makes a phone photo (often 3–10 MB) small enough to upload and to show in the POS: at most 800 px, WebP, or JPEG
 * where the browser can't write WebP (Safari). Also drops the photo's metadata, such as where it was taken.
 * Throws when the browser can't read the file.
 */
export async function preparePhoto(file: File): Promise<File> {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas is not available");
    ctx.fillStyle = "#ffffff"; // JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const type of Object.keys(PRODUCT_PHOTO_TYPES)) {
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.82));
      // A browser that can't write this type silently gives a PNG instead.
      if (blob?.type === type) return new File([blob], `photo.${PRODUCT_PHOTO_TYPES[type]}`, { type });
    }
    throw new Error("the photo could not be converted");
  } finally {
    image.close();
  }
}
