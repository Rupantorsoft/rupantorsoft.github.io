import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sameAmount, sslcSign, sslcSignatureValid } from "./sslc-sign";

describe("SSLCommerz signature", () => {
  const fields = { tran_id: "abc", val_id: "v1", amount: "999.00", status: "VALID", currency: "BDT" };
  it("accepts a correctly signed post", () => {
    const signed = { ...fields, ...sslcSign(fields, "store-pass") };
    expect(sslcSignatureValid(signed, "store-pass")).toBe(true);
  });
  it("rejects a tampered field, wrong password or missing signature", () => {
    const signed = { ...fields, ...sslcSign(fields, "store-pass") };
    expect(sslcSignatureValid({ ...signed, amount: "9.99" }, "store-pass")).toBe(false);
    expect(sslcSignatureValid(signed, "other")).toBe(false);
    expect(sslcSignatureValid(fields, "store-pass")).toBe(false);
  });
  it("matches the PHP reference algorithm (ksort, k=v joined by &, md5(store_passwd))", () => {
    const md5 = (v: string) => createHash("md5").update(v).digest("hex");
    const verify_sign = md5(`a=1&b=2&store_passwd=${md5("p")}`); // computed by hand, not by sslcSign
    expect(sslcSignatureValid({ a: "1", b: "2", verify_key: "b,a", verify_sign }, "p")).toBe(true);
    expect(sslcSignatureValid({ a: "1", b: "3", verify_key: "b,a", verify_sign }, "p")).toBe(false);
  });
});

describe("sameAmount", () => {
  it.each([
    ["999", "999.00", true],
    ["999.0", "999.00", true],
    ["999.000", "999.00", true],
    ["999.001", "999.00", false],
    ["9.99", "999.00", false],
    ["", "0", false],
    ["1e3", "1000", false],
    [null, "1", false],
  ])("%s vs %s → %s", (a, b, want) => expect(sameAmount(a, b)).toBe(want));
});
