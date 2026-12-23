import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { productPhotoUrl } from "./product-photos";

const path = "b0000000-0000-4000-8000-000000000001/c0000000-0000-4000-8000-000000000002.webp";

describe("productPhotoUrl", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example.com/");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("builds the public address from the stored path", () => {
    expect(productPhotoUrl(path)).toBe(`https://db.example.com/storage/v1/object/public/bazaros-products/${path}`);
  });

  it("shows nothing for a missing photo or anything that isn't a path in the bucket", () => {
    for (const bad of [null, undefined, "", "https://evil.example/x.webp", `../${path}`, path.replace(".webp", ".svg")]) {
      expect(productPhotoUrl(bad)).toBeNull();
    }
  });
});
