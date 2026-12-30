"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

function safeInternalPath(value: string | null, fallback = "/dashboard"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) {
    return fallback;
  }
  try {
    const resolved = new URL(value, "https://internal.invalid");
    if (resolved.origin !== "https://internal.invalid") return fallback;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}

export default function AuthForm() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeInternalPath(searchParams.get("next"));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading || rateLimited) return;
    setLoading(true);
    setMsg("");
    const normalizedEmail = email.trim().toLowerCase();
    try {
      const supabase = createClient();
      const appUrl = (process.env.NEXT_PUBLIC_APP_URL || window.location.origin).replace(/\/+$/, "");
      const result = mode === "login"
        ? await supabase.auth.signInWithPassword({ email: normalizedEmail, password })
        : await supabase.auth.signUp({
            email: normalizedEmail,
            password,
            options: {
              data: { phone: phone.trim() },
              emailRedirectTo: `${appUrl}/auth/callback?next=${encodeURIComponent(next)}`,
            },
          });

      if (result.error) {
        const text = result.error.message || "";
        if (/rate limit|too many requests|email.*limit/i.test(text)) {
          setRateLimited(true);
          setMsg("Email sending is temporarily rate-limited. Please wait before trying again.");
          window.setTimeout(() => setRateLimited(false), 60000);
        } else {
          setMsg(text || "We could not complete this request. Please try again.");
        }
        return;
      }

      if (mode === "signup" && !result.data.session) {
        const identities = result.data.user?.identities;
        if (identities && identities.length === 0) {
          setMsg("This email may already have an account. Switch to Login, or use Forgot password if you cannot remember the password.");
        } else {
          setMsg("Sign-up request received. Check your email for the confirmation link, then return here to log in. If no email arrives, check Spam or try Login if you already registered.");
        }
        return;
      }

      router.replace(next as Parameters<typeof router.replace>[0]);
      router.refresh();
    } catch (error) {
      setMsg(`Authentication failed: ${error instanceof Error ? error.message : "Unknown authentication error"}`);
    } finally {
      setLoading(false);
    }
  }

  async function google() {
    if (loading) return;
    setLoading(true);
    setMsg("");
    try {
      const supabase = createClient();
      const appUrl = (process.env.NEXT_PUBLIC_APP_URL || window.location.origin).replace(/\/+$/, "");
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${appUrl}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (error) {
        const text = error.message || "";
        setMsg(/provider is not enabled|unsupported provider/i.test(text)
          ? "Google sign-in is not enabled yet. The app administrator must enable Google in Supabase Authentication → Sign In / Providers and configure the OAuth Client ID and Client Secret."
          : text || "Google sign-in could not start. Please try again.");
      }
    } catch (error) {
      setMsg(`Authentication failed: ${error instanceof Error ? error.message : "Unknown authentication error"}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="cf-card" style={{ padding: 26 }}>
      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        <button type="button" className="cf-btn" style={{ flex: 1, opacity: mode === "login" ? 1 : .45 }} onClick={() => { setMode("login"); setMsg(""); setRateLimited(false); }}>Login</button>
        <button type="button" className="cf-btn" style={{ flex: 1, opacity: mode === "signup" ? 1 : .45 }} onClick={() => { setMode("signup"); setMsg(""); setRateLimited(false); }}>Sign up</button>
      </div>
      <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
        <input className="cf-input" placeholder="Email" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" />
        <input className="cf-input" placeholder="Password" type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={6} autoComplete={mode === "login" ? "current-password" : "new-password"} />
        {mode === "signup" && <input className="cf-input" placeholder="Phone number (optional)" value={phone} onChange={e => setPhone(e.target.value)} autoComplete="tel" />}
        <button className="cf-btn" disabled={loading || rateLimited}>{loading ? "Please wait..." : rateLimited ? "Try again later" : mode === "login" ? "Login" : "Create account"}</button>
      </form>
      {mode === "login" && <div style={{ textAlign: "right", marginTop: 10 }}><Link href="/forgot-password" className="cf-muted">Forgot password?</Link></div>}
      <div style={{ textAlign: "center", margin: "18px 0" }} className="cf-muted">or</div>
      <button type="button" className="cf-btn" style={{ width: "100%", background: "rgba(255,255,255,.08)" }} onClick={google} disabled={loading || rateLimited}>Continue with Google</button>
      {msg && <p role="status" aria-live="polite" style={{ marginTop: 14, padding: "12px 14px", borderRadius: 10, background: "rgba(139,124,255,.14)", color: "var(--foreground, inherit)", overflowWrap: "anywhere", lineHeight: 1.5 }}>{msg}</p>}
    </div>
  );
}
