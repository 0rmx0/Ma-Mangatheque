import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { setSessionCookie } from "@/lib/auth";
import { assertSameOrigin, checkRateLimit, clientIp } from "@/lib/oauth";
import {
  consumeWalletChallenge,
  extractNonce,
  fetchHerotag,
  isWalletAddress,
  verifyWalletSignature,
} from "@/lib/wallet";

const walletLoginSchema = z.object({
  address: z.string().max(128),
  message: z.string().min(1).max(2048),
  signature: z.string().max(256),
});

export async function POST(req: Request) {
  if (!assertSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!checkRateLimit(`wallet-login:ip:${clientIp(req)}`, 10, 60_000)) {
    return NextResponse.json({ error: "Trop de tentatives, réessayez plus tard" }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const parsed = walletLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
  const { address, message, signature } = parsed.data;
  if (!isWalletAddress(address)) {
    return NextResponse.json({ error: "Adresse MultiversX invalide" }, { status: 400 });
  }
  if (!checkRateLimit(`wallet-login:addr:${address}`, 5, 60_000)) {
    return NextResponse.json({ error: "Trop de tentatives, réessayez plus tard" }, { status: 429 });
  }
  const nonce = extractNonce(message);
  if (!nonce || !consumeWalletChallenge(nonce, address, message)) {
    return NextResponse.json({ error: "Challenge invalide ou expiré" }, { status: 401 });
  }
  const ok = await verifyWalletSignature(address, message, signature);
  if (!ok) {
    return NextResponse.json({ error: "Signature invalide" }, { status: 401 });
  }
  const herotag = await fetchHerotag(address);
  const user = await prisma.user.upsert({
    where: { walletAddress: address },
    update: {},
    create: {
      walletAddress: address,
      email: `${address}@wallet.multiversx.local`,
      name: herotag,
      passwordHash: null,
    },
  });
  await setSessionCookie(user.id, user.tokenVersion);
  return NextResponse.json({
    user: { id: user.id, email: user.email, name: user.name, walletAddress: user.walletAddress },
  });
}
