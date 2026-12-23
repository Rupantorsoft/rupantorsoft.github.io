import { supabasePublicEnv } from "./config";

/** Storage bucket for product photos (migration 011). Public to read, written by the shop's owner and managers. */
export const PRODUCT_PHOTO_BUCKET = "bazaros-products";

/** File types the bucket takes, with their extension. The browser converts every photo to one of these first. */
export const PRODUCT_PHOTO_TYPES: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg" };

/** The address of a photo, from the path kept in `products.image_url`. Null when there is no (valid) photo. */
export function productPhotoUrl(path: string | null | undefined): string | null {
  if (!path || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg)$/.test(path)) return null;
  return `${supabasePublicEnv().url.replace(/\/+$/, "")}/storage/v1/object/public/${PRODUCT_PHOTO_BUCKET}/${path}`;
}
