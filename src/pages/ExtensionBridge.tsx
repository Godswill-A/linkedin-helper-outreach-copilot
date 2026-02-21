import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Link2, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";

type BridgeState = "checking" | "sending" | "success" | "failed";

export default function ExtensionBridge() {
  const navigate = useNavigate();

  const [state, setState] = useState<BridgeState>("checking");
  const [email, setEmail] = useState<string | null>(null);
  const [detail, setDetail] = useState<string>("");
  const [hasWebSession, setHasWebSession] = useState<boolean>(false);

  const ackedRef = useRef(false);
  const triesRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  const maxTries = 20; // ~10 seconds at 500ms
  const intervalMs = 500;

  const origin = useMemo(() => window.location.origin, []);
  const targetOrigin = "*"; // avoids any targetOrigin mismatch issues

  function clearTimer() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  async function getSessionPayload() {
    // 1) Try normal session
    const { data } = await supabase.auth.getSession();
    let session = data?.session ?? null;

    // 2) If missing, try a refresh (sometimes session isn't hydrated yet)
    if (!session?.access_token || !session?.refresh_token) {
      try {
        await supabase.auth.refreshSession();
        const { data: data2 } = await supabase.auth.getSession();
        session = data2?.session ?? null;
      } catch {
        // ignore
      }
    }

    if (!session?.access_token || !session?.refresh_token) {
      console.warn("[Bridge] No valid session tokens available");
      return null;
    }

    const payload = {
      type: "VSC_AUTH_SESSION",
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      email: session.user?.email ?? null,
    };

    return payload;
  }

  async function startPosting() {
    clearTimer();
    ackedRef.current = false;
    triesRef.current = 0;

    setState("checking");
    setDetail("Checking your web login…");

    const payload = await getSessionPayload();

    if (!payload) {
      setHasWebSession(false);
      setState("failed");
      setDetail("You’re not signed in on the web app. Please sign in first.");
      return;
    }

    setHasWebSession(true);
    setEmail(typeof payload.email === "string" ? payload.email : null);
    setState("sending");
    setDetail("Waiting for the extension to confirm it received your login…");

    // Debug: prove the retry button is sending real tokens
    console.log("[Bridge] Posting auth payload", {
      type: payload.type,
      email: payload.email,
      access_len: payload.access_token?.length,
      refresh_len: payload.refresh_token?.length,
    });

    // Send immediately once
    window.postMessage(payload, targetOrigin);

    // Then retry until ACK
    timerRef.current = window.setInterval(() => {
      if (ackedRef.current) {
        clearTimer();
        return;
      }

      triesRef.current += 1;

      setDetail(
        `Waiting for extension confirmation… (attempt ${triesRef.current}/${maxTries})`
      );

      window.postMessage(payload, targetOrigin);

      if (triesRef.current >= maxTries) {
        clearTimer();
        setState("failed");
        setDetail(
          "No confirmation received from the extension. This usually means the extension isn’t installed, isn’t enabled, or hasn’t been reloaded."
        );
      }
    }, intervalMs);
  }

  async function signOutEverywhere() {
    // Web sign-out (source of truth)
    await supabase.auth.signOut();

    // Best-effort clear extension session (won't break if extension isn't present)
    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(() => {
        window.removeEventListener("message", onMsg);
        resolve();
      }, 1200);

      function onMsg(event: MessageEvent) {
        if (event.origin !== origin) return;
        const d: any = event.data;
        if (!d || typeof d !== "object") return;

        if (d.type === "VSC_AUTH_SESSION_CLEARED") {
          window.clearTimeout(timeout);
          window.removeEventListener("message", onMsg);
          resolve();
        }

        if (d.type === "VSC_AUTH_SESSION_CLEAR_ERROR") {
          window.clearTimeout(timeout);
          window.removeEventListener("message", onMsg);
          resolve();
        }
      }

      window.addEventListener("message", onMsg);
      window.postMessage({ type: "VSC_AUTH_CLEAR_SESSION" }, "*");
    });

    setHasWebSession(false);
    setEmail(null);
    setState("failed");
    setDetail("Signed out. Please sign in again.");
    navigate("/extension/connect", { replace: true });
  }

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // Only accept same-origin messages from our page/bridge
      if (event.origin !== origin) return;

      const d: any = event.data;
      if (!d || typeof d !== "object") return;

      if (d?.type) console.log("[Bridge] Received message:", d);

      if (d.type === "VSC_AUTH_SESSION_SAVED") {
        ackedRef.current = true;
        clearTimer();
        setState("success");
        setDetail("Connected ✅ Your extension is now signed in.");
      }

      if (d.type === "VSC_AUTH_SESSION_ERROR") {
        ackedRef.current = true;
        clearTimer();
        setState("failed");
        setDetail(
          `Extension reported an error saving session: ${
            d.error || "Unknown error"
          }`
        );
      }
    };

    window.addEventListener("message", onMessage);

    (async () => {
      setState("checking");
      setDetail("Checking your web login…");

      const { data } = await supabase.auth.getSession();
      const session = data?.session ?? null;

      if (!session?.user?.email) {
        setHasWebSession(false);
        setState("failed");
        setDetail("You’re not signed in on the web app. Please sign in first.");
        return;
      }

      setHasWebSession(true);
      setEmail(session.user.email);
      await startPosting();
    })();

    return () => {
      window.removeEventListener("message", onMessage);
      clearTimer();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin]);

  const icon =
    state === "success" ? (
      <CheckCircle2 className="h-5 w-5 text-green-600" />
    ) : state === "failed" ? (
      <AlertTriangle className="h-5 w-5 text-amber-600" />
    ) : (
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    );

  const title =
    state === "success"
      ? "Extension connected"
      : state === "failed"
      ? "Couldn’t reach the extension"
      : "Signing you into the extension";

  const subtitle =
    state === "success"
      ? "You can close this tab and go back to LinkedIn."
      : state === "failed"
      ? hasWebSession
        ? "Let’s fix it with a quick checklist."
        : "Sign in first, then we’ll connect the extension."
      : "Keep this tab open for a moment — we’re securely passing your login to the Chrome extension.";

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-10 max-w-3xl">
        <div className="flex items-center gap-2 mb-6">
          <Link2 className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-semibold">Connect Extension</h1>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-2xl">{title}</CardTitle>
            <CardDescription>{subtitle}</CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            <div className="flex items-start gap-3 rounded-md border bg-muted/30 p-4">
              <div className="mt-0.5">{icon}</div>
              <div className="space-y-1">
                <div className="text-sm font-medium">
                  {state === "sending"
                    ? "Sending your login to the extension…"
                    : state === "checking"
                    ? "Checking…"
                    : "Status"}
                </div>
                <div className="text-sm text-muted-foreground">{detail}</div>

                {email && (
                  <div className="text-sm text-muted-foreground">
                    Signed in as{" "}
                    <span className="font-medium text-foreground">{email}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Only show extension troubleshooting checklist if user is signed in */}
            {state === "failed" && hasWebSession && (
              <div className="rounded-md border p-4 space-y-3">
                <div className="text-sm font-semibold">Quick checklist</div>
                <ol className="list-decimal pl-5 text-sm text-muted-foreground space-y-1">
                  <li>
                    Open <span className="font-mono">chrome://extensions</span>
                  </li>
                  <li>
                    Ensure <strong>LinkedIn Helper</strong> is enabled
                  </li>
                  <li>
                    Click <strong>Reload</strong> on the extension
                  </li>
                  <li>
                    Come back here and press <strong>Retry</strong>
                  </li>
                  <li>
                    Then refresh LinkedIn and click <strong>Suggest</strong> on
                    any post
                  </li>
                </ol>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
{/* Not signed in -> Sign in CTA */}
{!hasWebSession ? (
  <Button className="w-full" onClick={() => navigate("/extension/connect")}>
    Sign in
  </Button>
) : state === "success" ? (
  <Button asChild className="w-full">
    <a
      href="https://www.linkedin.com/feed/"
      target="_blank"
      rel="noreferrer"
    >
      Open LinkedIn
    </a>
  </Button>
) : (
  <Button className="w-full" onClick={startPosting}>
    Retry
  </Button>
)}
               {/* Optional sign out button only makes sense when signed in */}
              {hasWebSession && (
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={signOutEverywhere}
                >
                  Sign out everywhere
                </Button>
              )}

              <Button
                variant="outline"
                className="w-full"
                onClick={() => navigate("/extension/connect?manual=true")}
              >
                Back to Connect page
              </Button>
            </div>

            <div className="text-xs text-muted-foreground">
              Tip: if you changed any files inside{" "}
              <span className="font-mono">/extension</span>, you must reload the
              extension in <span className="font-mono">chrome://extensions</span>{" "}
              before it can pick up the changes.
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
