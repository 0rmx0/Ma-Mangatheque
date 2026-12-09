"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Message } from "@multiversx/sdk-core/out/core/message";

const WALLET_URL = "https://wallet.multiversx.com";
const WC_RELAY = "wss://relay.walletconnect.com";
const WC_PROJECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "";

const SS_ADDRESS = "mvx_login_address";
const SS_MESSAGE = "mvx_login_message";

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function fetchChallenge(address: string): Promise<string> {
  const res = await fetch(`/api/auth/wallet/challenge?address=${encodeURIComponent(address)}`);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.message) {
    throw new Error(data?.error ?? "Impossible de préparer la connexion");
  }
  return data.message as string;
}

async function postWalletLogin(
  address: string,
  message: string,
  signature: string,
): Promise<void> {
  const res = await fetch("/api/auth/wallet/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address, message, signature }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error ?? "Échec de la connexion");
  }
}

export default function WalletLoginButtons({ redirect }: { redirect: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const webWalletHandling = useRef(false);

  async function finishLogin(address: string, message: string, signature: string) {
    await postWalletLogin(address, message, signature);
    sessionStorage.removeItem(SS_ADDRESS);
    sessionStorage.removeItem(SS_MESSAGE);
    router.push(redirect);
    router.refresh();
  }

  async function loginWithExtension() {
    const { ExtensionProvider } = await import("@multiversx/sdk-extension-provider");
    const provider = ExtensionProvider.getInstance();
    await provider.init();
    if (!provider.isInitialized()) {
      throw new Error("Extension MultiversX introuvable (xPortal desktop)");
    }
    const { address } = await provider.login();
    const message = await fetchChallenge(address);
    const signed = await provider.signMessage(
      new Message({ data: new TextEncoder().encode(message) }),
    );
    if (!signed.signature) throw new Error("Le wallet n'a pas signé le message");
    return { address, message, signature: toHex(signed.signature) };
  }

  async function loginWithWalletConnect() {
    if (!WC_PROJECT_ID) throw new Error("WalletConnect non configuré");
    const { WalletConnectV2Provider } = await import("@multiversx/sdk-wallet-connect-provider");
    const provider = new WalletConnectV2Provider(
      {
        onClientLogin: () => undefined,
        onClientLogout: () => undefined,
        onClientEvent: () => undefined,
      },
      "1",
      WC_RELAY,
      WC_PROJECT_ID,
    );
    await provider.init();
    const account = await provider.login();
    if (!account?.address) throw new Error("Le wallet n'a pas retourné d'adresse");
    const message = await fetchChallenge(account.address);
    const signed = await provider.signMessage(
      new Message({ data: new TextEncoder().encode(message) }),
    );
    if (!signed.signature) throw new Error("Le wallet n'a pas signé le message");
    return { address: account.address, message, signature: toHex(signed.signature) };
  }

  async function startWebWalletLogin() {
    const { WalletProvider } = await import("@multiversx/sdk-web-wallet-provider");
    const provider = new WalletProvider(WALLET_URL);
    await provider.login({
      callbackUrl: `${window.location.origin}/login?wallet=login`,
    });
  }

  // Web wallet redirect flow: the wallet sends the user back to /login with
  // ?wallet=login (address) then ?wallet=sign (message signature).
  useEffect(() => {
    const phase = searchParams.get("wallet");
    if (webWalletHandling.current) return;
    if (phase === "login") {
      const address = searchParams.get("address");
      if (!address) return;
      webWalletHandling.current = true;
      (async () => {
        try {
          const message = await fetchChallenge(address);
          sessionStorage.setItem(SS_ADDRESS, address);
          sessionStorage.setItem(SS_MESSAGE, message);
          const { WalletProvider } = await import("@multiversx/sdk-web-wallet-provider");
          const provider = new WalletProvider(WALLET_URL);
          await provider.signMessage(
            new Message({ data: new TextEncoder().encode(message) }),
            { callbackUrl: `${window.location.origin}/login?wallet=sign` },
          );
        } catch (e) {
          setError(e instanceof Error ? e.message : "Échec de la connexion");
          webWalletHandling.current = false;
        }
      })();
    } else if (phase === "sign") {
      const signature = searchParams.get("signature");
      const address = sessionStorage.getItem(SS_ADDRESS);
      const message = sessionStorage.getItem(SS_MESSAGE);
      if (!signature || !address || !message) return;
      webWalletHandling.current = true;
      setBusy("web");
      (async () => {
        try {
          await finishLogin(address, message, signature);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Échec de la connexion");
          sessionStorage.removeItem(SS_ADDRESS);
          sessionStorage.removeItem(SS_MESSAGE);
          webWalletHandling.current = false;
          setBusy(null);
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  async function run(label: string, fn: () => Promise<{ address: string; message: string; signature: string }>) {
    setError(null);
    setBusy(label);
    try {
      const { address, message, signature } = await fn();
      await finishLogin(address, message, signature);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec de la connexion");
      setBusy(null);
    }
  }

  return (
    <div className="wallet-login">
      <div className="auth-divider"><span>ou se connecter avec un wallet MultiversX</span></div>
      <div className="wallet-buttons">
        <button
          type="button"
          className="btn"
          disabled={busy !== null}
          onClick={() => run("extension", loginWithExtension)}
        >
          {busy === "extension" ? "Veuillez patienter…" : "Extension MultiversX"}
        </button>
        {WC_PROJECT_ID && (
          <button
            type="button"
            className="btn"
            disabled={busy !== null}
            onClick={() => run("xportal", loginWithWalletConnect)}
          >
            {busy === "xportal" ? "Veuillez patienter…" : "xPortal (mobile)"}
          </button>
        )}
        <button
          type="button"
          className="btn"
          disabled={busy !== null}
          onClick={() => {
            setError(null);
            setBusy("web");
            startWebWalletLogin().catch((e) => {
              setError(e instanceof Error ? e.message : "Échec de la connexion");
              setBusy(null);
            });
          }}
        >
          {busy === "web" ? "Redirection vers le wallet…" : "Web Wallet"}
        </button>
      </div>
      {error && <p className="message error">{error}</p>}
    </div>
  );
}
