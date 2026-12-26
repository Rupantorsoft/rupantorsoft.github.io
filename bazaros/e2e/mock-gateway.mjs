// Local stand-in for bKash Tokenized Checkout, SSLCommerz and RupantorPay, for end-to-end tests ONLY.
// Started by playwright.config.ts on 127.0.0.1:4010. Run the app with the E2E_* values from
// e2e/README.md so its gateway URLs point here. No real gateway, keys or money are involved.
import { createHash } from "node:crypto";
import http from "node:http";

const PORT = Number(process.env.MOCK_GATEWAY_PORT ?? 4010);
const ORIGIN = `http://127.0.0.1:${PORT}`;
// Test-only credentials the app must present (see e2e/README.md). Not real keys.
const BKASH = { username: "e2e-user", password: "e2e-pass", appKey: "e2e-app-key", appSecret: "e2e-app-secret" };
const SSLC = { storeId: "e2e-store", storePassword: "e2e-store-pass" };

const RUPANTORPAY_KEY = "e2e-rupantorpay-key";

const rupantor = new Map(); // transaction id → { amount, metadata, urls, status }
const bkash = new Map(); // paymentID → { amount, invoice, callbackURL, status, trxID, payAmount }
const sslc = new Map(); // sessionkey → { tranId, amount, urls, valId, bankTranId, payAmount }
let seq = 0;
const md5 = (s) => createHash("md5").update(s, "utf8").digest("hex");

function sign(fields) {
  // Independent copy of SSLCommerz's verify_sign algorithm (ksort, k=v&…, md5(store_passwd)).
  const keys = Object.keys(fields);
  const data = { ...fields, store_passwd: md5(SSLC.storePassword) };
  const str = Object.keys(data).sort().map((k) => `${k}=${data[k]}`).join("&");
  return { ...fields, verify_key: keys.join(","), verify_sign: md5(str) };
}

async function body(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  if ((req.headers["content-type"] ?? "").includes("json")) return raw ? JSON.parse(raw) : {};
  return Object.fromEntries(new URLSearchParams(raw));
}
const json = (res, code, obj) => {
  res.writeHead(code, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
};
const html = (res, markup) => {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><meta charset="utf-8"><title>Mock gateway</title><body style="font-family:sans-serif">${markup}</body>`);
};
const redirect = (res, to) => {
  res.writeHead(302, { Location: to });
  res.end();
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const autoPost = (action, fields) =>
  `<form method="post" action="${esc(action)}">${Object.entries(fields)
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
    .join("")}<button type="submit">Return to merchant</button></form>`;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, ORIGIN);
  const p = url.pathname;
  try {
    // ---------------- bKash ----------------
    if (req.method === "POST" && p === "/bkash/tokenized/checkout/token/grant") {
      const b = await body(req);
      if (req.headers.username !== BKASH.username || req.headers.password !== BKASH.password || b.app_key !== BKASH.appKey || b.app_secret !== BKASH.appSecret) {
        return json(res, 200, { statusCode: "2079", statusMessage: "Invalid credentials" });
      }
      return json(res, 200, { statusCode: "0000", id_token: "e2e-token", refresh_token: "r", expires_in: 3600, token_type: "Bearer" });
    }
    if (req.method === "POST" && p.startsWith("/bkash/tokenized/checkout/")) {
      if (req.headers.authorization !== "e2e-token" || req.headers["x-app-key"] !== BKASH.appKey) {
        return json(res, 200, { statusCode: "2079", statusMessage: "Unauthorized" });
      }
      const b = await body(req);
      if (p.endsWith("/create")) {
        const paymentID = `TR00${++seq}MOCK${Date.now()}`;
        bkash.set(paymentID, { amount: b.amount, invoice: b.merchantInvoiceNumber, callbackURL: b.callbackURL, status: "Initiated" });
        return json(res, 200, { statusCode: "0000", statusMessage: "Successful", paymentID, bkashURL: `${ORIGIN}/bkash/pay?paymentID=${paymentID}`, amount: b.amount, currency: "BDT", transactionStatus: "Initiated", merchantInvoiceNumber: b.merchantInvoiceNumber });
      }
      const pay = bkash.get(b.paymentID);
      if (!pay) return json(res, 200, { statusCode: "2056", statusMessage: "Invalid payment ID" });
      if (p.endsWith("/execute")) {
        if (pay.status !== "Approved") return json(res, 200, { statusCode: "2117", statusMessage: "Payment not approved", paymentID: b.paymentID, transactionStatus: pay.status });
        pay.status = "Completed";
        pay.trxID = `MOCKTRX${seq}${Date.now() % 100000}`;
      }
      if (p.endsWith("/execute") || p.endsWith("/payment/status")) {
        return json(res, 200, {
          statusCode: "0000", statusMessage: "Successful", paymentID: b.paymentID, trxID: pay.trxID,
          transactionStatus: pay.status, amount: pay.payAmount ?? pay.amount, currency: "BDT", intent: "sale",
          merchantInvoiceNumber: pay.invoice,
        });
      }
    }
    if (req.method === "GET" && p === "/bkash/pay") {
      const id = url.searchParams.get("paymentID");
      const pay = bkash.get(id);
      if (!pay) return html(res, "Unknown payment");
      return html(res, `<h1>bKash (mock)</h1><p>Pay ৳${esc(pay.amount)} to BazarOS</p>
        <p><a id="pay" href="${ORIGIN}/bkash/act?paymentID=${esc(id)}&do=pay">Confirm payment</a></p>
        <p><a id="pay-wrong-amount" href="${ORIGIN}/bkash/act?paymentID=${esc(id)}&do=tamper">Pay ৳9.99 instead</a></p>
        <p><a id="cancel" href="${ORIGIN}/bkash/act?paymentID=${esc(id)}&do=cancel">Cancel</a></p>`);
    }
    if (req.method === "GET" && p === "/bkash/act") {
      const id = url.searchParams.get("paymentID");
      const pay = bkash.get(id);
      if (!pay) return html(res, "Unknown payment");
      const act = url.searchParams.get("do");
      if (act === "cancel") pay.status = "Cancelled";
      else {
        pay.status = "Approved";
        if (act === "tamper") pay.payAmount = "9.99";
      }
      return redirect(res, `${pay.callbackURL}?paymentID=${encodeURIComponent(id)}&status=${act === "cancel" ? "cancel" : "success"}&signature=mock`);
    }

    // ---------------- SSLCommerz ----------------
    if (req.method === "POST" && p === "/sslc/gwprocess/v4/api.php") {
      const b = await body(req);
      if (b.store_id !== SSLC.storeId || b.store_passwd !== SSLC.storePassword) return json(res, 200, { status: "FAILED", failedreason: "Store Credential Error" });
      for (const k of ["tran_id", "total_amount", "currency", "success_url", "fail_url", "cancel_url", "ipn_url", "cus_name", "cus_email", "cus_phone", "cus_add1", "product_name"]) {
        if (!b[k]) return json(res, 200, { status: "FAILED", failedreason: `missing ${k}` });
      }
      const sessionkey = `SESS${++seq}${Date.now()}`;
      sslc.set(sessionkey, { tranId: b.tran_id, amount: b.total_amount, success: b.success_url, fail: b.fail_url, cancel: b.cancel_url, ipn: b.ipn_url });
      return json(res, 200, { status: "SUCCESS", sessionkey, GatewayPageURL: `${ORIGIN}/sslc/pay?session=${sessionkey}` });
    }
    if (req.method === "GET" && p === "/sslc/pay") {
      const s = sslc.get(url.searchParams.get("session"));
      if (!s) return html(res, "Unknown session");
      const key = url.searchParams.get("session");
      return html(res, `<h1>SSLCommerz (mock)</h1><p>Pay ৳${esc(s.amount)}</p>
        <p><a id="pay" href="${ORIGIN}/sslc/act?session=${esc(key)}&do=pay">Pay</a></p>
        <p><a id="cancel" href="${ORIGIN}/sslc/act?session=${esc(key)}&do=cancel">Cancel</a></p>`);
    }
    if (req.method === "GET" && p === "/sslc/act") {
      const s = sslc.get(url.searchParams.get("session"));
      if (!s) return html(res, "Unknown session");
      if (url.searchParams.get("do") === "cancel") {
        return html(res, autoPost(s.cancel, sign({ tran_id: s.tranId, status: "CANCELLED", amount: s.amount, currency: "BDT" })));
      }
      s.valId = `VAL${seq}${Date.now()}`;
      s.bankTranId = `BANK${seq}${Date.now() % 100000}`;
      const fields = sign({ tran_id: s.tranId, val_id: s.valId, amount: s.amount, currency: "BDT", status: "VALID", bank_tran_id: s.bankTranId, card_type: "BKASH-BKash" });
      // Server-to-server IPN first (like the real gateway), then the browser return.
      await fetch(s.ipn, { method: "POST", body: new URLSearchParams(fields) }).catch(() => undefined);
      return html(res, autoPost(s.success, fields));
    }
    if (req.method === "GET" && p === "/sslc/validator/api/validationserverAPI.php") {
      if (url.searchParams.get("store_id") !== SSLC.storeId || url.searchParams.get("store_passwd") !== SSLC.storePassword) {
        return json(res, 200, { status: "INVALID_TRANSACTION" });
      }
      const valId = url.searchParams.get("val_id");
      const s = [...sslc.values()].find((x) => x.valId === valId);
      if (!s) return json(res, 200, { status: "INVALID_TRANSACTION" });
      return json(res, 200, {
        status: "VALID", tran_id: s.tranId, val_id: valId, amount: s.amount, store_amount: s.amount,
        currency: "BDT", currency_type: "BDT", currency_amount: s.amount, bank_tran_id: s.bankTranId, card_type: "BKASH-BKash",
      });
    }
    // ---------------- RupantorPay ----------------
    if (req.method === "POST" && p.startsWith("/rupantorpay/api/payment/")) {
      const b = await body(req);
      if (req.headers["x-api-key"] !== RUPANTORPAY_KEY) return json(res, 200, { status: false, message: "Invalid API key" });
      if (p.endsWith("/checkout")) {
        for (const k of ["fullname", "email", "amount", "success_url", "cancel_url"]) {
          if (!b[k]) return json(res, 200, { status: false, message: `missing ${k}` });
        }
        const id = `RP${++seq}T${Date.now()}`;
        rupantor.set(id, { amount: b.amount, metadata: b.metadata, success: b.success_url, cancel: b.cancel_url, webhook: b.webhook_url, status: "PENDING" });
        return json(res, 200, { status: true, message: "Payment link created", payment_url: `${ORIGIN}/rupantorpay/pay?id=${id}` });
      }
      const pay = rupantor.get(b.transaction_id);
      if (!pay) return json(res, 200, { status: false, message: "Invalid transaction" });
      if (pay.status === "OUTAGE") return json(res, 502, { status: false });
      return json(res, 200, { fullname: "x", email: "x", amount: pay.amount, transaction_id: b.transaction_id, trx_id: pay.status === "COMPLETED" ? `BK${b.transaction_id}` : "", currency: "BDT", metadata: pay.metadata, payment_method: "bkash", status: pay.status });
    }
    if (req.method === "GET" && p === "/rupantorpay/pay") {
      const id = url.searchParams.get("id");
      const pay = rupantor.get(id);
      if (!pay) return html(res, "Unknown payment");
      const act = (what, label) => `<p><a id="${what}" href="${ORIGIN}/rupantorpay/act?id=${esc(id)}&do=${what}">${label}</a></p>`;
      return html(res, `<h1>RupantorPay (mock)</h1><p>Pay ৳${esc(pay.amount)}</p>${act("pay", "Pay")}${act("pay-wrong-amount", "Pay ৳9.99 instead")}${act("pay-later", "Pay, confirmed later")}${act("pay-outage", "Pay while the gateway is down")}${act("cancel", "Cancel")}`);
    }
    if (req.method === "GET" && p === "/rupantorpay/act") {
      const id = url.searchParams.get("id");
      const pay = rupantor.get(id);
      if (!pay) return html(res, "Unknown payment");
      const act = url.searchParams.get("do");
      if (act === "cancel") return redirect(res, pay.cancel);
      if (act === "pay-wrong-amount") pay.amount = "9.99";
      if (act === "pay-outage") pay.status = "OUTAGE";
      else if (act !== "pay-later") {
        pay.status = "COMPLETED";
        if (pay.webhook) await fetch(pay.webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionId: id, status: "COMPLETED" }) }).catch(() => undefined);
      }
      return redirect(res, `${pay.success}?transactionId=${id}&paymentMethod=bkash&paymentAmount=${pay.amount}&paymentFee=0&currency=BDT&status=${pay.status}`);
    }
    if (req.method === "POST" && p === "/rupantorpay/confirm") { // test hook: the wallet confirms a "pay-later" payment, or an outage ends
      const pay = rupantor.get(url.searchParams.get("id"));
      if (pay) pay.status = "COMPLETED";
      return json(res, 200, { ok: Boolean(pay) });
    }
    if (p === "/health") return json(res, 200, { ok: true });
    json(res, 404, { error: "not found" });
  } catch (e) {
    json(res, 500, { error: String(e) });
  }
});

server.listen(PORT, "127.0.0.1", () => console.log(`mock gateway on ${ORIGIN}`));
