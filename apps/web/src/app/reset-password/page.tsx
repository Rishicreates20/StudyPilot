"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, NoticeBanner, PasswordInput, TopBar } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { useToast } from "@/components/providers/toast";
import { Frame } from "@/components/shell/frame";
import { ScreenSkeleton } from "@/components/shell/states";
import { getSupabase, openRecoveryLink } from "@/lib/supabase";

export default function ResetPassword() {
  const { session } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  /** undefined while the link is being checked. */
  const [linkOk, setLinkOk] = useState<boolean>();
  const email = session?.user.email;

  useEffect(() => {
    let live = true;
    openRecoveryLink().then((ok) => { if (live) setLinkOk(ok); });
    return () => { live = false; };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setErr("Use at least 8 characters.");
    setBusy(true);
    const { error } = await getSupabase().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setErr(error.message);
    toast("Password updated");
    router.replace("/today");
  }

  return (
    <Frame>
      <TopBar title="New password" onBack={() => router.push("/sign-in")} backLabel="Back to sign in" />
      <form className="app-main" onSubmit={submit} noValidate>
        {linkOk === false || (linkOk && session === null) ? (
          <NoticeBanner tone="error" title="This reset link has expired or was already used">
            Go back to sign in and choose “Forgot password?” to get a new one.
          </NoticeBanner>
        ) : !linkOk || !session ? (
          <ScreenSkeleton />
        ) : (
          <>
            <p className="app-p app-muted">Choose a new password for {email ? <strong>{email}</strong> : "your StudyPilot account"}.</p>
            <PasswordInput label="New password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} error={err} aria-invalid={!!err} />
            <Button type="submit" size="lg" fullWidth loading={busy}>
              {busy ? "Saving…" : "Save password"}
            </Button>
          </>
        )}
      </form>
    </Frame>
  );
}
