import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign as edSign } from "node:crypto";
import { Address, Message, MessageComputer } from "@multiversx/sdk-core";
import {
  consumeWalletChallenge,
  createWalletChallenge,
  extractNonce,
  isWalletAddress,
  looksLikeHerotag,
  verifyWalletSignature,
} from "../lib/wallet.ts";

function generateAddress(): { address: string; privateKey: KeyObject } {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pubHex = publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("hex");
  return { address: Address.newFromHex(pubHex).toBech32(), privateKey };
}

function signMessage(message: string, privateKey: KeyObject): string {
  const mc = new MessageComputer();
  const sig = edSign(null, mc.computeBytesForSigning(new Message({ data: Buffer.from(message, "utf8") })), privateKey);
  return sig.toString("hex");
}

test("isWalletAddress / looksLikeHerotag", () => {
  assert.equal(isWalletAddress("erd1qyu5wthldzr8wx5c9ucg8kjagg0jfs53s8nr3zpz3hypefsdd8ssycr6th"), true);
  assert.equal(isWalletAddress("alice.mx"), false);
  assert.equal(isWalletAddress("garbage"), false);
  assert.equal(looksLikeHerotag("alice.mx"), true);
  assert.equal(looksLikeHerotag("@alice"), true);
  assert.equal(looksLikeHerotag("erd1qyu5wthldzr8wx5c9ucg8kjagg0jfs53s8nr3zpz3hypefsdd8ssycr6th"), false);
});

test("challenge is single-use and bound to address and message", () => {
  const { address } = generateAddress();
  const now = Date.now();
  const { nonce, message } = createWalletChallenge(address, now);
  assert.equal(extractNonce(message), nonce);
  assert.equal(consumeWalletChallenge(nonce, address, message, now + 1000), true);
  assert.equal(consumeWalletChallenge(nonce, address, message, now + 2000), false);
  const other = createWalletChallenge(address, now);
  assert.equal(consumeWalletChallenge(other.nonce, address, "forged", now), false);
  assert.equal(consumeWalletChallenge(other.nonce, "erd1qqqqqqqqqqqqqpgqhe8t5je257q8jk7yvx37mv9c4rv8w5h0llls8798qj", other.message, now), false);
  const expired = createWalletChallenge(address, now - 10 * 60 * 1000);
  assert.equal(consumeWalletChallenge(expired.nonce, address, expired.message, now), false);
});

test("verifyWalletSignature accepts a genuine ed25519 signature", async () => {
  const { address, privateKey } = generateAddress();
  const { message } = createWalletChallenge(address);
  const signature = signMessage(message, privateKey);
  assert.equal(await verifyWalletSignature(address, message, signature), true);
});

test("verifyWalletSignature rejects tampered message, wrong address and bad input", async () => {
  const { address, privateKey } = generateAddress();
  const { message } = createWalletChallenge(address);
  const signature = signMessage(message, privateKey);
  assert.equal(await verifyWalletSignature(address, message + "x", signature), false);
  const other = generateAddress();
  assert.equal(await verifyWalletSignature(other.address, message, signature), false);
  assert.equal(await verifyWalletSignature("alice.mx", message, signature), false);
  assert.equal(await verifyWalletSignature(address, message, "zz"), false);
});
