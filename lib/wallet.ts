import { randomBytes } from "crypto";
import {
  Address,
  Message,
  MessageComputer,
  UserVerifier,
} from "@multiversx/sdk-core";

const MX_API = "https://api.multiversx.com";
export const WALLET_CHALLENGE_TTL_MS = 5 * 60 * 1000;

const HEROTAG_RE = /^[a-z0-9][a-z0-9_.-]{1,60}$/i;

export function isWalletAddress(value: string): boolean {
  return value.startsWith("erd1") && Address.isValid(value);
}

export function looksLikeHerotag(value: string): boolean {
  const v = value.trim().replace(/^@/, "");
  return v.length > 0 && !v.startsWith("erd1") && HEROTAG_RE.test(v);
}

// Resolves a MultiversX herotag (xalias, e.g. "alice.mx" / "alice.elrond" /
// "@alice") to its erd1... address via the public MultiversX API.
export async function resolveHerotag(alias: string): Promise<string | null> {
  const name = alias.trim().replace(/^@/, "").toLowerCase();
  const candidates = [name, name.replace(/\.(mx|elrond)$/, "")];
  for (const candidate of candidates) {
    try {
      const res = await fetch(`${MX_API}/usernames/${encodeURIComponent(candidate)}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      const addr = data?.address;
      if (typeof addr === "string" && isWalletAddress(addr)) return addr;
    } catch {
      // try the next candidate form
    }
  }
  return null;
}

// Returns the herotag (without TLD) registered on the given address, if any.
export async function fetchHerotag(address: string): Promise<string | null> {
  try {
    const res = await fetch(`${MX_API}/accounts/${address}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const username = data?.data?.account?.username ?? data?.username;
    if (typeof username !== "string" || !username) return null;
    return username.replace(/\.(mx|elrond)$/, "");
  } catch {
    return null;
  }
}

type WalletChallenge = {
  address: string;
  message: string;
  expiresAt: number;
};

// In-memory, per-process challenge store (single-instance deploy). A nonce is
// single-use and expires after WALLET_CHALLENGE_TTL_MS.
const challenges = new Map<string, WalletChallenge>();

function pruneChallenges(now: number) {
  for (const [nonce, c] of challenges) {
    if (c.expiresAt <= now) challenges.delete(nonce);
  }
}

export function createWalletChallenge(
  address: string,
  now: number = Date.now(),
): { nonce: string; message: string } {
  pruneChallenges(now);
  if (challenges.size > 1000) challenges.clear();
  const nonce = randomBytes(16).toString("hex");
  const message = [
    "Connexion à Ma Mangathèque",
    `Adresse : ${address}`,
    `Nonce : ${nonce}`,
    `Date : ${new Date(now).toISOString()}`,
  ].join("\n");
  challenges.set(nonce, {
    address,
    message,
    expiresAt: now + WALLET_CHALLENGE_TTL_MS,
  });
  return { nonce, message };
}

export function extractNonce(message: string): string | null {
  const line = message.split("\n").find((l) => l.startsWith("Nonce : "));
  const nonce = line?.slice("Nonce : ".length).trim();
  return nonce && /^[0-9a-f]{32}$/.test(nonce) ? nonce : null;
}

// Single-use: the nonce is removed whether the check passes or not.
export function consumeWalletChallenge(
  nonce: string,
  address: string,
  message: string,
  now: number = Date.now(),
): boolean {
  const c = challenges.get(nonce);
  challenges.delete(nonce);
  if (!c || c.expiresAt <= now) return false;
  return c.address === address && c.message === message;
}

const messageComputer = new MessageComputer();

// Verifies an ed25519 signature over the MultiversX signed-message encoding
// ("MultiversX Signed Message" prefix) for the given erd1... address.
export async function verifyWalletSignature(
  address: string,
  message: string,
  signatureHex: string,
): Promise<boolean> {
  try {
    if (!isWalletAddress(address)) return false;
    if (!/^[0-9a-fA-F]{128}$/.test(signatureHex)) return false;
    const verifier = UserVerifier.fromAddress(Address.newFromBech32(address));
    const bytes = messageComputer.computeBytesForVerifying(
      new Message({ data: Buffer.from(message, "utf8") }),
    );
    return await verifier.verify(bytes, Buffer.from(signatureHex, "hex"));
  } catch {
    return false;
  }
}
