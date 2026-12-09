import { NextResponse } from "next/server";
import {
  createWalletChallenge,
  isWalletAddress,
  looksLikeHerotag,
  resolveHerotag,
} from "@/lib/wallet";
import { checkRateLimit, clientIp } from "@/lib/oauth";

export async function GET(req: Request) {
  if (!checkRateLimit(`wallet-challenge:ip:${clientIp(req)}`, 20, 60_000)) {
    return NextResponse.json({ error: "Trop de tentatives, réessayez plus tard" }, { status: 429 });
  }
  const input = (new URL(req.url).searchParams.get("address") ?? "").trim();
  if (!input) {
    return NextResponse.json({ error: "Adresse ou alias requis" }, { status: 400 });
  }
  let address: string | null = null;
  if (isWalletAddress(input)) {
    address = input;
  } else if (looksLikeHerotag(input)) {
    address = await resolveHerotag(input);
  }
  if (!address) {
    return NextResponse.json({ error: "Adresse ou alias MultiversX introuvable" }, { status: 404 });
  }
  const { message } = createWalletChallenge(address);
  return NextResponse.json({ address, message });
}
