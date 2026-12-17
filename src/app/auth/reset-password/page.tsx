"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import styled from "styled-components";
import { Button, Logo } from "@/components";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const Page = styled.main`
  min-height: 100vh; display: grid; place-items: center; padding: 24px; background: var(--uc-navy);
  .card { width: min(460px, 100%); padding: 36px; background: var(--uc-paper); border-radius: var(--r-sm); box-shadow: var(--shadow-lg); }
  h1 { margin: 25px 0 8px; color: var(--uc-navy); font-size: 29px; }
  p { color: var(--uc-grey); font-size: 13px; line-height: 1.6; }
  label { display: block; margin: 20px 0 6px; color: var(--uc-navy); font-size: 12px; font-weight: 700; }
  input { width: 100%; padding: 12px; border: 1px solid var(--uc-line); border-radius: 5px; font: inherit; background: #fff; }
  .message { margin: 18px 0; padding: 12px; border-radius: 5px; background: #f5e8eb; color: var(--uc-wine); font-size: 13px; line-height: 1.5; }
  .success { background: #e8f2eb; color: #275b3d; }
  .foot { margin-top: 20px; }
  .foot a { color: var(--uc-wine); }
`;

export default function ResetPasswordPage() {
  const [state, setState] = useState<"checking" | "ready" | "saving" | "done" | "error">("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setMessage("The UrbanCode sign-in service is not configured on this device.");
      setState("error");
      return;
    }
    let cancelled = false;
    const initialize = async () => {
      const url = new URL(window.location.href);
      const fragment = new URLSearchParams(url.hash.slice(1));
      const accessToken = fragment.get("access_token");
      const refreshToken = fragment.get("refresh_token");
      const code = url.searchParams.get("code");
      const error = fragment.get("error") || url.searchParams.get("error");
      window.history.replaceState(null, "", url.pathname);
      if (error) {
        if (!cancelled) { setMessage("This reset link has expired or is invalid. Request a new link."); setState("error"); }
        return;
      }
      const supabase = createClient();
      if (accessToken && refreshToken) {
        const { error: sessionError } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        if (sessionError) {
          if (!cancelled) { setMessage("This reset link has expired or is invalid. Request a new link."); setState("error"); }
          return;
        }
      } else if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) {
          if (!cancelled) { setMessage("This reset link has expired or is invalid. Request a new link."); setState("error"); }
          return;
        }
      }
      const { data, error: userError } = await supabase.auth.getUser();
      if (!cancelled) {
        if (userError || !data.user) {
          setMessage("Open the latest password reset email, or request a new link.");
          setState("error");
        } else {
          setEmail(data.user.email ?? "");
          setState("ready");
        }
      }
    };
    void initialize();
    return () => { cancelled = true; };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (password.length < 8 || password !== confirmation) {
      setMessage("Use at least 8 characters and make sure both passwords match.");
      return;
    }
    setState("saving");
    setMessage("");
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setMessage(error.message);
      setState("ready");
      return;
    }
    setPassword("");
    setConfirmation("");
    await supabase.auth.signOut();
    setMessage("Your password has been updated. Sign in to open your workspace.");
    setState("done");
  };

  return <Page><section className="card"><Logo /><h1>Choose a new password</h1>
    {state === "checking" && <p role="status">Checking your reset link…</p>}
    {state === "ready" && <p>Account: <strong>{email}</strong></p>}
    {message && <div className={`message${state === "done" ? " success" : ""}`} role="status">{message}</div>}
    {(state === "ready" || state === "saving") && <form onSubmit={submit}>
      <label htmlFor="new-password">New password</label>
      <input id="new-password" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required disabled={state === "saving"} />
      <label htmlFor="confirm-password">Confirm password</label>
      <input id="confirm-password" type="password" autoComplete="new-password" minLength={8} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required disabled={state === "saving"} />
      <Button type="submit" variant="primary" size="md" disabled={state === "saving"} style={{ width: "100%", marginTop: 22 }}>{state === "saving" ? "Saving…" : "Update password"}</Button>
    </form>}
    <p className="foot"><Link href={state === "error" ? "/auth/forgot-password" : "/login"}>{state === "error" ? "Request a new reset link" : "Return to sign in"}</Link></p>
  </section></Page>;
}
