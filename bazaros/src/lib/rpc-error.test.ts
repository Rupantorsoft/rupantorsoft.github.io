import { describe, expect, it } from "vitest";
import bn from "@/i18n/dictionaries/bn";
import en from "@/i18n/dictionaries/en";
import { rpcErrorMessage } from "./rpc-error";

describe("rpcErrorMessage", () => {
  it("maps RPC codes to the user's language", () => {
    expect(rpcErrorMessage(en, { message: "overpayment: collecting 61.00 but the customer owes 60.00" })).toBe(
      "That is more than is owed: collecting 61.00 but the customer owes 60.00",
    );
    expect(rpcErrorMessage(bn, { message: "not_authorized: your role cannot do this in this business" })).toBe("আপনার রোলে এটা করা যায় না।");
    expect(rpcErrorMessage(en, { message: "permission denied for table x", code: "42501" })).toBe("Your role can't do this.");
    expect(rpcErrorMessage(en, { message: "plan_ended: renew the plan to continue", code: "P0001" })).toBe("The shop's plan has ended. Renew it to continue.");
    expect(rpcErrorMessage(en, { message: "boom" })).toBe("Something went wrong: boom");
  });
});
