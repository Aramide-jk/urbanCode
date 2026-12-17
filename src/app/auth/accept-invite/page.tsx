"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styled from "styled-components";
import { Button, Logo } from "@/components";
import { getRoleHome } from "@/lib/auth/roles";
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

type State = "checking" | "confirm" | "verifying" | "ready" | "saving" | "done" | "error";
type MeResponse = { data?: { memberships?: Array<{ role: string; home: string | null }> } };

export default function AcceptInvitePage() {
  const router = useRouter();
  const [state, setState] = useState<State>("checking");
  const [email, setEmail] = useState("");
  const [tokenHash, setTokenHash] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setMessage("The UrbanCode data service is not configured on this device.");
      setState("error");
      return;
    }

    let cancelled = false;
    const finish = async () => {
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const errorCode = fragment.get("error_code");
      const error = fragment.get("error");
      const accessToken = fragment.get("access_token");
      const refreshToken = fragment.get("refresh_token");
      const search = new URLSearchParams(window.location.search);
      const code = search.get("code");
      const inviteTokenHash = search.get("token_hash");
      window.history.replaceState(null, "", window.location.pathname);

      if (error || errorCode) {
        if (!cancelled) {
          setMessage(errorCode === "otp_expired"
            ? "This invitation link has expired or was already used. Ask the UrbanCode administrator for a new invitation. Open the new link only once."
            : "This invitation could not be accepted. Ask the UrbanCode administrator for a new invitation.");
          setState("error");
        }
        return;
      }

      if (inviteTokenHash && search.get("type") === "invite") {
        if (!cancelled) {
          setTokenHash(inviteTokenHash);
          setState("confirm");
        }
        return;
      }

      try {
        const supabase = createClient();
        if (accessToken && refreshToken) {
          const { error: sessionError } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
          if (sessionError) throw sessionError;
        } else {
          if (code) {
            const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
            if (exchangeError) throw exchangeError;
          }
        }
        const { data, error: userError } = await supabase.auth.getUser();
        if (userError || !data.user) throw new Error("This invitation has not created a sign-in session. Ask for a new invitation.");
        if (!cancelled) {
          setEmail(data.user.email ?? "");
          setState("ready");
        }
      } catch {
        if (!cancelled) {
          setMessage("This invitation could not be completed. Ask the UrbanCode administrator for a new invitation.");
          setState("error");
        }
      }
    };
    void finish();
    return () => { cancelled = true; };
  }, []);

  const verifyInvitation = async () => {
    if (!tokenHash) return;
    setState("verifying");
    setMessage("");
    const { data, error } = await createClient().auth.verifyOtp({ token_hash: tokenHash, type: "invite" });
    setTokenHash("");
    if (error || !data.user) {
      setMessage("This invitation link has expired or was already used. Ask the UrbanCode administrator for a new invitation.");
      setState("error");
      return;
    }
    setEmail(data.user.email ?? "");
    setState("ready");
  };

  const setPasswordAndContinue = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (password.length < 8 || password !== confirmPassword) {
      setMessage("Use at least 8 characters and make sure both passwords match.");
      return;
    }
    setMessage("");
    setState("saving");
    const { error } = await createClient().auth.updateUser({ password });
    if (error) {
      setMessage(error.message);
      setState("ready");
      return;
    }
    setPassword("");
    setConfirmPassword("");
    const response = await fetch("/api/auth/me", { cache: "no-store" });
    if (response.ok) {
      const result = await response.json() as MeResponse;
      const destination = result.data?.memberships?.map((membership) => membership.home || getRoleHome(membership.role)).find(Boolean);
      if (destination) {
        router.replace(destination);
        router.refresh();
        return;
      }
    }
    setMessage("Your password is ready. An administrator must activate your UrbanCode role before you can enter the workspace.");
    setState("done");
  };

  return <Page><section className="card"><Logo /><h1>Accept your invitation</h1>
    <p>Set a password to finish creating your UrbanCode account.</p>
    {state === "checking" && <p role="status">Checking your invitation…</p>}
    {state === "confirm" && <Button type="button" variant="primary" size="md" onClick={() => void verifyInvitation()} style={{ width: "100%", marginTop: 22 }}>Accept invitation</Button>}
    {state === "verifying" && <p role="status">Verifying your invitation…</p>}
    {message && <div className={`message${state === "done" ? " success" : ""}`} role="status">{message}</div>}
    {(state === "ready" || state === "saving") && <form onSubmit={setPasswordAndContinue}>
      {email && <p>Account: <strong>{email}</strong></p>}
      <label htmlFor="new-password">New password</label>
      <input id="new-password" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required disabled={state === "saving"} />
      <label htmlFor="confirm-password">Confirm password</label>
      <input id="confirm-password" type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required disabled={state === "saving"} />
      <Button type="submit" variant="primary" size="md" disabled={state === "saving"} style={{ width: "100%", marginTop: 22 }}>{state === "saving" ? "Saving…" : "Set password"}</Button>
    </form>}
    <p className="foot"><Link href="/login">Return to sign in</Link></p>
  </section></Page>;
}
