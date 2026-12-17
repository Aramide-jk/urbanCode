"use client";

import { useEffect } from "react";

export function InviteRedirect() {
  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const isInvite = fragment.get("type") === "invite";
    const isRecovery = fragment.get("type") === "recovery";
    const isFailedInvite = fragment.get("error") === "access_denied" && fragment.get("error_code") === "otp_expired";
    if (isInvite || isFailedInvite) {
      window.location.replace(`/auth/accept-invite${window.location.hash}`);
    } else if (isRecovery) {
      window.location.replace(`/auth/reset-password${window.location.hash}`);
    }
  }, []);

  return null;
}
