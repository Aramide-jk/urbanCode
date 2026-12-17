"use client";

import { useEffect, useState } from "react";
import styled from "styled-components";
import { Logo, Button } from "@/components";
import Link from "next/link";
import { roleCanAccessPath } from "@/lib/auth/roles";
import { getSupabaseSetupMessage, isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/client";

const AuthBg = styled.div`
  min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px;
  background: linear-gradient(90deg, rgba(9,29,49,.94), rgba(9,29,49,.8)), url("/urbancode-assets/aviation.png") center/cover;
`;
const AuthCard = styled.div`
  background: var(--uc-paper); width: min(440px,100%); padding: 40px; border-radius: var(--r-sm); box-shadow: var(--shadow-lg);
  h1{font-size:28px;color:var(--uc-navy);margin:4px 0 8px} p{font-size:11px;color:var(--uc-grey);margin-bottom:24px}
  .eyebrow{font-size:8px;letter-spacing:.2em;text-transform:uppercase;color:var(--uc-wine);font-weight:700;margin-top:20px}
`;
const Field = styled.div`
  margin-bottom:15px;label{font-size:9px;text-transform:uppercase;letter-spacing:.1em;color:var(--uc-navy);font-weight:700;display:block;margin-bottom:4px}
  input{width:100%;padding:10px;border:1px solid var(--uc-line);border-radius:4px;font-size:12px;background:#fff}input:focus{outline:2px solid rgba(125,38,59,.2);border-color:var(--uc-wine)}
`;
const Feedback = styled.div<{ $error?: boolean }>`
  margin:0 0 16px;padding:11px 12px;border-radius:5px;background:${p=>p.$error?"#fbebeb":"#e8f2eb"};color:${p=>p.$error?"#8f2138":"#275b3d"};font-size:11px;line-height:1.5
`;

type MeResponse = { data?: { memberships?: Array<{ role: string; home: string | null }> }; error?: { code?: string; message?: string } };

export default function AuthWrapper() {
  const [routeReason, setRouteReason] = useState("");
  const [requestedPath, setRequestedPath] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [feedback, setFeedback] = useState("");
  const [isError, setIsError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const configured = isSupabaseConfigured();

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    setRouteReason(query.get("reason") ?? "");
    setRequestedPath(query.get("next") ?? "");
  }, []);

  const setupMessage = routeReason === "setup_required"
    ? "This workspace needs its Supabase connection configured before protected pages can open."
    : "";

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!configured) {
      setIsError(true);
      setFeedback(getSupabaseSetupMessage());
      return;
    }

    setIsLoading(true);
    setFeedback("");
    setIsError(false);
    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) {
        setIsError(true);
        const message = signInError.code === "invalid_credentials"
          ? "Supabase rejected that email and password. Check that you are using the password you just saved for this exact email address."
          : signInError.code === "email_not_confirmed"
            ? "Supabase has not confirmed this email address yet. Open the confirmation email before signing in."
            : signInError.status === 429 || signInError.code === "over_request_rate_limit"
              ? "Too many sign-in attempts. Wait a few minutes, then try again."
              : `Supabase could not sign you in (${signInError.code || signInError.status || "unknown error"}). Please try again.`;
        setFeedback(message);
        return;
      }

      const response = await fetch("/api/auth/me", { cache: "no-store" });
      const result = await response.json() as MeResponse;
      if (!response.ok || !result.data?.memberships?.length) {
        if (result.error?.code === "NO_ACTIVE_MEMBERSHIP") await supabase.auth.signOut();
        setIsError(true);
        setFeedback(result.error?.message || "We couldn’t verify your UrbanCode workspace access. Try again or contact an administrator.");
        return;
      }

      const mayOpenRequestedPath = result.data.memberships.some((membership) =>
        roleCanAccessPath(membership.role, requestedPath),
      );
      const destination = mayOpenRequestedPath
        ? requestedPath
        : result.data.memberships.find((membership) => membership.home)?.home;
      if (!destination) {
        await supabase.auth.signOut();
        setIsError(true);
        setFeedback("Your account has an active membership, but its role has no workspace assigned. Contact an administrator.");
        return;
      }

      window.location.assign(destination);
    } catch {
      setIsError(true);
      setFeedback("The sign-in service is unavailable. Check your connection and try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const routeMessage = routeReason === "forbidden"
    ? "Your active UrbanCode role doesn’t have access to that workspace."
    : routeReason === "sign_in"
      ? "Sign in to continue to your workspace."
      : "";

  return (
    <AuthBg>
      <AuthCard>
        <Logo />
        <div className="eyebrow">Enterprise &amp; Client Access</div>
        <h1>Welcome back.</h1>
        <p>Sign in to your UrbanCode account to open your assigned workspace.</p>

        {setupMessage && <Feedback $error role="alert">{setupMessage}</Feedback>}
        {routeMessage && <Feedback $error role="status">{routeMessage}</Feedback>}
        {!configured && !setupMessage && <Feedback $error role="status">{getSupabaseSetupMessage()}</Feedback>}
        {feedback && <Feedback $error={isError} role={isError ? "alert" : "status"}>{feedback}</Feedback>}

        <form onSubmit={handleSubmit}>
          <Field>
            <label htmlFor="email">Email address</label>
            <input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" required disabled={isLoading} />
          </Field>
          <Field>
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required disabled={isLoading} />
          </Field>
          <Button variant="primary" size="md" style={{ width: "100%" }} type="submit" disabled={isLoading || !configured}>
            {isLoading ? "Signing in…" : "Sign in to workspace"}
          </Button>
        </form>

        <div style={{ marginTop: 16, textAlign: "center" }}>
          <Link href="/auth/forgot-password" style={{ fontSize: 12, color: "var(--uc-wine)" }}>
            Forgot your password?
          </Link>
        </div>

        <div style={{ marginTop: 20, textAlign: "center" }}>
          <Link href="/" style={{ fontSize: 10, color: "var(--uc-grey)", textTransform: "uppercase", letterSpacing: ".1em" }}>
            ← Back to Public Website
          </Link>
        </div>
      </AuthCard>
    </AuthBg>
  );
}
