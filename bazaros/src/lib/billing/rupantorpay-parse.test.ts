import { describe, expect, it } from "vitest";
import { belongsTo, findTransactionId, parsePayment } from "./rupantorpay-parse";

const ID = "0b6f3c1e-0000-4000-8000-000000000001";
const paid = {
  status: "COMPLETED", transaction_id: "RP123", trx_id: "BKX1", amount: "999.00", currency: "BDT",
  payment_method: "bkash", metadata: { product: "bazaros", payment_id: ID },
};

describe("parsePayment", () => {
  it("reads the documented answer", () => {
    expect(parsePayment(paid)).toEqual({
      status: "COMPLETED", transactionId: "RP123", trxId: "BKX1", amount: "999.00", currency: "BDT",
      method: "bkash", product: "bazaros", paymentId: ID,
    });
  });
  it("accepts metadata as a JSON string and under its other name", () => {
    expect(parsePayment({ ...paid, metadata: JSON.stringify(paid.metadata) }).paymentId).toBe(ID);
    expect(parsePayment({ ...paid, metadata: undefined, meta_data: paid.metadata }).paymentId).toBe(ID);
  });
  it("never reads an error answer as paid", () => {
    expect(parsePayment({ status: false, message: "Invalid" }).status).toBe("UNKNOWN");
    expect(parsePayment({ status: true }).status).toBe("UNKNOWN");
  });
});

describe("belongsTo", () => {
  it("ties a payment to one checkout of this product", () => {
    expect(belongsTo(parsePayment(paid), "RP123", ID)).toBe(true);
    expect(belongsTo(parsePayment(paid), "RP999", ID)).toBe(false);
    expect(belongsTo(parsePayment(paid), "RP123", ID.replace(/1$/, "2"))).toBe(false);
    expect(belongsTo(parsePayment({ ...paid, metadata: { product: "reachflow", payment_id: ID } }), "RP123", ID)).toBe(false);
    expect(belongsTo(parsePayment({ ...paid, metadata: undefined }), "RP123", ID)).toBe(false);
  });
});

describe("findTransactionId", () => {
  it("accepts the documented spellings and refuses odd values", () => {
    expect(findTransactionId({ transactionId: "RP123" })).toBe("RP123");
    expect(findTransactionId({}, { transaction_id: "RP123" })).toBe("RP123");
    expect(findTransactionId({ transactionId: "../x y" })).toBeNull();
    expect(findTransactionId({ status: "COMPLETED" })).toBeNull();
  });
});
