"use client";

import { useState, type FormEvent } from "react";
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

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isSupabaseConfigured()) {
      setMessage("The UrbanCode sign-in service is not configured on this device.");
      setStatus("error");
      return;
    }
    setStatus("sending");
    setMessage("");
    const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/reset-password`,
    });
    if (error) {
      const isRateLimited = error.status === 429 || error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit";
      setMessage(isRateLimited
        ? "Supabase has temporarily limited reset emails. If you already received a link, use the newest one. Otherwise, wait for the email limit to reset before requesting another."
        : "We could not send the reset link. Please check the email address and try again later.");
      setStatus("error");
      return;
    }
    setMessage("If this email has an UrbanCode account, a password reset link is on its way. Open the latest email on this device.");
    setStatus("sent");
  };

  return <Page><section className="card"><Logo /><h1>Reset your password</h1>
    <p>Enter your account email and we will send you a link to choose a new password.</p>
    {message && <div className={`message${status === "sent" ? " success" : ""}`} role="status">{message}</div>}
    <form onSubmit={submit}>
      <label htmlFor="email">Email address</label>
      <input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required disabled={status === "sending"} />
      <Button type="submit" variant="primary" size="md" disabled={status === "sending"} style={{ width: "100%", marginTop: 22 }}>{status === "sending" ? "Sending…" : "Send reset link"}</Button>
    </form>
    <p className="foot"><Link href="/login">Return to sign in</Link></p>
  </section></Page>;
}
