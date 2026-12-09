"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import WalletLoginButtons from "@/components/WalletLoginButtons";

type Mode = "login" | "register";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Only same-origin relative paths are allowed (no open redirect).
  const rawRedirect = searchParams.get("redirect") || "/";
  const redirect =
    rawRedirect.startsWith("/") && !rawRedirect.startsWith("//") && !rawRedirect.startsWith("/\\")
      ? rawRedirect
      : "/";
  const [mode, setMode] = useState<Mode>("login");
  const [registrationOpen, setRegistrationOpen] = useState(true);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/auth/registration")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.open === false) {
          setRegistrationOpen(false);
          setMode("login");
        }
      })
      .catch(() => undefined);
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (mode === "register") {
      if (password !== confirm) {
        setError("Les mots de passe ne correspondent pas");
        return;
      }
      if (password.length < 8) {
        setError("Le mot de passe doit contenir au moins 8 caractères");
        return;
      }
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/auth/${mode === "login" ? "login" : "register"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          ...(mode === "register" ? { name: name || undefined } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Une erreur est survenue");
        return;
      }
      router.push(redirect);
      router.refresh();
    } catch {
      setError("Erreur réseau");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel auth-panel">
      <div className="mode-switch" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "login"}
          className={`btn${mode === "login" ? " btn-primary" : ""}`}
          onClick={() => {
            setMode("login");
            setError(null);
          }}
        >
          Connexion
        </button>
        {registrationOpen && (
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            className={`btn${mode === "register" ? " btn-primary" : ""}`}
            onClick={() => {
              setMode("register");
              setError(null);
            }}
          >
            Créer un compte
          </button>
        )}
      </div>
      {!registrationOpen && (
        <p className="message">La création de compte est désactivée.</p>
      )}
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="auth-email">E-mail</label>
          <input
            id="auth-email"
            className="input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        {mode === "register" && (
          <div className="field">
            <label htmlFor="auth-name">Nom (facultatif)</label>
            <input
              id="auth-name"
              className="input"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        )}
        <div className="field">
          <label htmlFor="auth-password">Mot de passe</label>
          <input
            id="auth-password"
            className="input"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={mode === "register" ? 8 : undefined}
          />
        </div>
        {mode === "register" && (
          <div className="field">
            <label htmlFor="auth-confirm">Confirmer le mot de passe</label>
            <input
              id="auth-confirm"
              className="input"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
            />
          </div>
        )}
        <div className="form-actions">
          <button className="btn btn-primary" type="submit" disabled={busy || !email || !password}>
            {busy
              ? "Veuillez patienter…"
              : mode === "login"
                ? "Se connecter"
                : "Créer mon compte"}
          </button>
        </div>
      </form>
      {mode === "login" && (
        <p className="muted auth-alt">
          <Link href="/forgot-password">Mot de passe oublié ?</Link>
        </p>
      )}
      {error && <p className="message error">{error}</p>}
      <WalletLoginButtons redirect={redirect} />
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
