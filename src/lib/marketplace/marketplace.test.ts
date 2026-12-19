import assert from "node:assert/strict";
import test from "node:test";
import { applyDeal, createDeal } from "./escrow.ts";
import { formatGram, parseGramToNano, splitFee } from "./money.ts";
import { moderateText, screenFile } from "./moderate.ts";
import { checkInitData, routeBotCommand } from "./telegram.ts";
import { normalizeLines, upsertLine } from "./cart.ts";

const GRAM = 1_000_000_000n;

test("97/3 split on 100 GRAM leaves dust with the seller", () => {
  const price = parseGramToNano("100");
  const { fee, seller } = splitFee(price);
  assert.equal(fee, 3n * GRAM);
  assert.equal(seller, 97n * GRAM);
  assert.equal(fee + seller, price);
  assert.equal(formatGram(fee), "3");
  assert.equal(formatGram(seller), "97");
});

test("one nano does not create a platform fee", () => {
  const { fee, seller } = splitFee(1n);
  assert.equal(fee, 0n);
  assert.equal(seller, 1n);
});

test("deal lifecycle: fund, deliver, complete books once", () => {
  const price = 100n * GRAM;
  const split = splitFee(price);
  let deal = createDeal(price, split.fee, split.seller);
  deal = applyDeal(deal, { type: "fund", txHash: "abc123456789", amountNano: price });
  assert.equal(deal.status, "FUNDED");
  assert.equal(deal.feeBooked, false);
  deal = applyDeal(deal, { type: "deliver" });
  deal = applyDeal(deal, { type: "complete" });
  assert.equal(deal.status, "COMPLETED");
  assert.equal(deal.feeBooked, true);
  assert.throws(() => applyDeal(deal, { type: "complete" }), /illegal|replay/);
});

test("refund and cancel do not book the fee", () => {
  const price = 10n * GRAM;
  const split = splitFee(price);
  const funded = applyDeal(createDeal(price, split.fee, split.seller), {
    type: "fund",
    txHash: "deadbeef99",
    amountNano: price,
  });
  const refunded = applyDeal(funded, { type: "refund" });
  assert.equal(refunded.status, "REFUNDED");
  assert.equal(refunded.feeBooked, false);
  assert.throws(() => applyDeal(refunded, { type: "complete" }));

  const fresh = createDeal(price, split.fee, split.seller);
  const cancelled = applyDeal(fresh, { type: "cancel" });
  assert.equal(cancelled.status, "CANCELLED");
  assert.equal(cancelled.feeBooked, false);
});

test("dispute then release or refund", () => {
  const price = 50n * GRAM;
  const split = splitFee(price);
  let deal = createDeal(price, split.fee, split.seller);
  deal = applyDeal(deal, { type: "fund", txHash: "ff00ff00aa", amountNano: price });
  deal = applyDeal(deal, { type: "dispute" });
  assert.equal(deal.status, "DISPUTED");
  assert.throws(() => applyDeal(deal, { type: "deliver" }));
  const released = applyDeal(deal, { type: "complete" });
  assert.equal(released.feeBooked, true);
  const refunded = applyDeal(deal, { type: "refund" });
  assert.equal(refunded.feeBooked, false);
});

test("rejects amount mismatch and replayed funding", () => {
  const price = 5n * GRAM;
  const split = splitFee(price);
  const deal = createDeal(price, split.fee, split.seller);
  assert.throws(
    () => applyDeal(deal, { type: "fund", txHash: "abc123456789", amountNano: price - 1n }),
    /amount_mismatch/,
  );
  const funded = applyDeal(deal, { type: "fund", txHash: "abc123456789", amountNano: price });
  assert.throws(
    () => applyDeal(funded, { type: "fund", txHash: "zzzzzzzzzz", amountNano: price }),
    /replay_or_illegal/,
  );
});

test("moderation does not reject a single ambiguous word", () => {
  const one = moderateText(["Дизайн личного кабинета для сервиса"]);
  assert.equal(one.status, "approved");
  const soft = moderateText(["Помогу с аккаунтом: настрою профиль и передам ключ от макета"]);
  assert.equal(soft.status, "quarantined");
  const hard = moderateText(["Продам аккаунт с логином"]);
  assert.equal(hard.status, "rejected");
});

test("file screen rejects disguised executables and quarantines deliverables", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);
  const ok = screenFile({
    filename: "cover.png",
    mime: "image/png",
    bytes: png,
    maxBytes: 1000,
    purpose: "image",
    antivirus: false,
  });
  assert.equal(ok.status, "approved");
  const lie = screenFile({
    filename: "photo.png",
    mime: "image/png",
    bytes: new Uint8Array([0x4d, 0x5a, 0, 0]),
    maxBytes: 1000,
    purpose: "image",
    antivirus: false,
  });
  assert.equal(lie.status, "rejected");
  const zip = screenFile({
    filename: "pack.zip",
    mime: "application/zip",
    bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]),
    maxBytes: 1000,
    purpose: "deliverable",
    antivirus: false,
  });
  assert.equal(zip.status, "quarantined");
});

test("initData signature and bot menu", async () => {
  const crypto = await import("node:crypto");
  const token = "123:TEST";
  const user = JSON.stringify({ id: 42, username: "ada" });
  const authDate = String(Math.floor(Date.now() / 1000));
  const pairs = [
    ["auth_date", authDate],
    ["query_id", "aa"],
    ["user", user],
  ].sort(([a], [b]) => a.localeCompare(b));
  const dataCheck = pairs.map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(token).digest();
  const hash = crypto.createHmac("sha256", secret).update(dataCheck).digest("hex");
  const init = new URLSearchParams([...pairs, ["hash", hash]]).toString();
  const ok = await checkInitData(init, token);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.telegramId, "42");
  const bad = await checkInitData(init, "other");
  assert.equal(bad.ok, false);
  const menu = routeBotCommand("/start");
  assert.ok(menu.buttons.includes("Не пришёл товар"));
  assert.match(routeBotCommand("Запрос возврата").text, /не бот|человек/i);
});

test("platform fee wallet format", () => {
  const wallet = "UQB_tGYt6IIFHT_XlYwfNTzXsz0B19BAmxWD7r0zwzochNRz";
  assert.equal(wallet.length, 48);
  assert.match(wallet, /^(EQ|UQ)[A-Za-z0-9_-]{46}$/);
});

test("cart keeps unique listings and drops junk", () => {
  const clean = normalizeLines([
    { id: "p-web", title: "Сайт", priceNano: "100", discountBps: 0, imageUrl: "/catalog/web.jpg", shopName: "Lumen", sample: true },
    { id: "p-web", title: "duplicate" },
    { id: "", title: "no" },
    null,
    { id: "p-bot", title: "Бот", priceNano: "200", sample: false },
  ]);
  assert.equal(clean.length, 2);
  assert.equal(clean[0]?.id, "p-web");
  const again = upsertLine(clean, clean[0]!);
  assert.equal(again.added, false);
  assert.equal(again.lines.length, 2);
  const added = upsertLine(clean, {
    id: "p-art",
    title: "Арт",
    priceNano: "300",
    discountBps: 0,
    imageUrl: "",
    shopName: "",
    sample: true,
  });
  assert.equal(added.added, true);
  assert.equal(added.lines.length, 3);
});
