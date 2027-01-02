"use client";

import { useEffect, useState } from "react";
import styled from "styled-components";
import { Button, Logo } from "@/components";
import { createClient } from "@/lib/supabase/client";
import { getRoleHome } from "@/lib/auth/roles";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { signOutOfWorkspace } from "@/lib/auth/signout";

const Page = styled.main`
  min-height:100vh;display:grid;place-items:center;background:var(--uc-navy);padding:24px;
  .card{width:min(440px,100%);background:var(--uc-paper);padding:34px;border-radius:var(--r-sm);box-shadow:var(--shadow-lg)}
  h1{font-size:29px;color:var(--uc-navy);margin:24px 0 7px}p{font-size:12px;line-height:1.55;color:var(--uc-grey)}
  label{display:block;color:var(--uc-navy);font-size:11px;font-weight:700;margin:17px 0 5px}
  input{width:100%;padding:11px;border:1px solid var(--uc-line);border-radius:5px;font:inherit;font-size:12px;background:#fff}
  .message{padding:12px;border-radius:5px;background:#f5e8eb;color:var(--uc-wine);overflow-wrap:anywhere;margin:16px 0}
  .switch{border:0;background:none;color:var(--uc-wine);text-decoration:underline;font:inherit;font-size:12px;cursor:pointer;margin-top:16px}
`;

export default function InvitePage() {
  const [token, setToken] = useState("");
  const [mode, setMode] = useState<"sign_in" | "create_account">("sign_in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [checkingAccount, setCheckingAccount] = useState(true);
  const [invitedEmail, setInvitedEmail] = useState("");
  const wrongAccount = Boolean(invitedEmail && signedInEmail && signedInEmail.toLowerCase() !== invitedEmail.toLowerCase());

  const openWorkspace = (role: string) => {
    window.history.replaceState(null, "", "/invite");
    window.location.replace(getRoleHome(role) || "/login");
  };

  const openExistingAccess = async () => {
    const response = await fetch("/api/auth/me", { cache: "no-store" });
    if (!response.ok) return false;
    const result = await response.json() as { data?: { email?: string; memberships?: Array<{ role: string }> } };
    if (result.data?.email?.toLowerCase() !== invitedEmail.toLowerCase()) return false;
    const role = result.data.memberships?.find((item) => getRoleHome(item.role))?.role;
    if (!role) return false;
    openWorkspace(role);
    return true;
  };

  const claim = async (inviteToken: string) => {
    const response = await fetch("/api/invitations/claim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: inviteToken }) });
    const result = await response.json();
    if (!response.ok) {
      if (await openExistingAccess()) return;
      throw new Error(result.error?.message || "The invitation could not be accepted.");
    }
    openWorkspace(result.data.role);
  };

  useEffect(() => {
    const targetEmail = new URLSearchParams(window.location.search).get("email") || "";
    setInvitedEmail(targetEmail);
    setEmail(targetEmail);
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
    if (!/^[0-9a-f]{64}$/.test(value)) { setMessage("This invitation link is invalid or incomplete."); setCheckingAccount(false); return; }
    setToken(value);
    if (!isSupabaseConfigured()) { setMessage("The UrbanCode data service is not configured yet."); setCheckingAccount(false); return; }
    const check = async () => {
      try {
        const { data } = await createClient().auth.getUser();
        setSignedInEmail(data.user?.email || null);
      } catch { setMessage("Could not check the signed-in account. Refresh and try again."); }
      finally { setCheckingAccount(false); }
    };
    void check();
  }, []);

  const continueSignedIn = async () => {
    if (!token) return;
    if (invitedEmail && signedInEmail?.toLowerCase() !== invitedEmail.toLowerCase()) { setMessage(`This invitation is for ${invitedEmail}. Sign out and use that account.`); return; }
    setBusy(true); setMessage("");
    try { await claim(token); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not accept this invitation."); }
    finally { setBusy(false); }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); if (!token || !isSupabaseConfigured()) return;
    if (wrongAccount) { setMessage(`Sign out of ${signedInEmail} before signing in as ${invitedEmail}.`); return; }
    setBusy(true); setMessage("");
    try {
      if (invitedEmail && email.trim().toLowerCase() !== invitedEmail.toLowerCase()) throw new Error(`Use the invited email address: ${invitedEmail}.`);
      const supabase = createClient();
      if (mode === "create_account") {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: name.trim() } } });
        if (error) throw new Error(error.message);
        if (!data.session) { setMessage("Check your email to verify the account, then return to this invitation link and sign in."); return; }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw new Error("Could not sign in. Check your email and password.");
        if (data.user?.email?.toLowerCase() !== invitedEmail.toLowerCase()) throw new Error(`Sign in as ${invitedEmail} to accept this invitation.`);
        setSignedInEmail(data.user.email);
      }
      await claim(token);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not accept this invitation."); }
    finally { setBusy(false); }
  };

  return <Page><div className="card"><Logo /><h1>Join UrbanCode</h1><p>Use the email address that received this invitation. Your project access begins after your account is verified.</p>
    {message && <div className="message" role="status">{message}</div>}
    {token && invitedEmail && <p>Invitation for <strong>{invitedEmail}</strong>.</p>}
    {token && signedInEmail && <div className="message" style={{ background: "#edf2f4", color: "var(--uc-navy)" }}>
      Signed in as <strong>{signedInEmail}</strong>. {invitedEmail && signedInEmail.toLowerCase() !== invitedEmail.toLowerCase() ? `Sign out and use ${invitedEmail} to accept this invitation.` : "Continue with this account to accept the invitation."}
      {(!invitedEmail || signedInEmail.toLowerCase() === invitedEmail.toLowerCase()) && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void continueSignedIn()} style={{ display: "block", marginTop: 12 }}>Continue as {signedInEmail}</Button>}
      {invitedEmail && signedInEmail.toLowerCase() !== invitedEmail.toLowerCase() && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={async () => { try { if (await signOutOfWorkspace()) setSignedInEmail(null); } catch { setMessage("Could not sign out. Try again."); } }} style={{ display: "block", marginTop: 12 }}>Sign out of this account</Button>}
    </div>}
    {token && checkingAccount && <p>Checking the signed-in account…</p>}
    {token && !checkingAccount && !signedInEmail && <form onSubmit={submit}>
      {mode === "create_account" && <><label htmlFor="invite-name">Full name</label><input id="invite-name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={120} /></>}
      <label htmlFor="invite-email">Email</label><input id="invite-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
      <label htmlFor="invite-password">Password</label><input id="invite-password" type="password" autoComplete={mode === "create_account" ? "new-password" : "current-password"} minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required />
      <Button type="submit" variant="primary" size="md" disabled={busy || !isSupabaseConfigured()} style={{ width: "100%", marginTop: 20 }}>{busy ? "Please wait…" : mode === "create_account" ? "Create account and join" : "Sign in and join"}</Button>
    </form>}
    {token && !checkingAccount && !signedInEmail && <button className="switch" type="button" onClick={() => { setMode(mode === "sign_in" ? "create_account" : "sign_in"); setMessage(""); }}>{mode === "sign_in" ? "Need an account? Create one" : "Already have an account? Sign in"}</button>}
  </div></Page>;
}
