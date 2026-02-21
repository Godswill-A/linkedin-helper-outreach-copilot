import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CheckCircle2, Loader2, Link2, ArrowRight } from "lucide-react";
import { toast } from "sonner";

type Status = "loading" | "signed_out" | "signed_in";

export default function ExtensionConnect() {
  const navigate = useNavigate();

  const [status, setStatus] = useState<Status>("loading");
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
  let alive = true;

  const params = new URLSearchParams(window.location.search);
  const manual = params.get("manual") === "true";

  const init = async () => {
    const { data } = await supabase.auth.getSession();
    const session = data?.session ?? null;

    if (!alive) return;

    if (session?.user?.email) {
      setSignedInEmail(session.user.email);
      setStatus("signed_in");

      // Only auto-redirect if NOT in manual mode
      if (!manual) {
        navigate("/extension/bridge", { replace: true });
      }
      return;
    }

    setStatus("signed_out");
  };

  init();

  const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
    if (!alive) return;

    if (session?.user?.email) {
      setSignedInEmail(session.user.email);
      setStatus("signed_in");
    } else {
      setSignedInEmail(null);
      setStatus("signed_out");
    }
  });

  return () => {
    alive = false;
    sub.subscription.unsubscribe();
  };
}, [navigate]);

  const signIn = async () => {
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;

      toast.success("Signed in ✅");
      navigate("/extension/bridge", { replace: true });
    } catch (e: any) {
      toast.error(e?.message || "Sign in failed");
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    try {
      // 1) Web sign-out (source of truth)
      await supabase.auth.signOut();

      // 2) Best-effort: clear extension session too
      const cleared = await clearExtensionSession(1200);

      toast.success(cleared ? "Signed out everywhere" : "Signed out (extension clear attempted)");
    } finally {
      setBusy(false);
    }
  };

  const clearExtensionSession = async (timeoutMs = 1200) => {
    return new Promise<boolean>((resolve) => {
      let done = false;

      const timer = window.setTimeout(() => {
        if (done) return;
        done = true;
        window.removeEventListener("message", onMsg);
        resolve(false);
      }, timeoutMs);

      function onMsg(event: MessageEvent) {
        if (event.origin !== window.location.origin) return;
        const d: any = event.data;
        if (!d || typeof d !== "object") return;

        if (d.type === "VSC_AUTH_SESSION_CLEARED") {
          if (done) return;
          done = true;
          window.clearTimeout(timer);
          window.removeEventListener("message", onMsg);
          resolve(true);
        }

        if (d.type === "VSC_AUTH_SESSION_CLEAR_ERROR") {
          if (done) return;
          done = true;
          window.clearTimeout(timer);
          window.removeEventListener("message", onMsg);
          resolve(false);
        }
      }

      window.addEventListener("message", onMsg);
      window.postMessage({ type: "VSC_AUTH_CLEAR_SESSION" }, "*");
    });
  };



  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-10 max-w-2xl">
        <div className="flex items-center gap-2 mb-6">
          <Link2 className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-semibold">Install / Connect Extension</h1>
        </div>

        {/* Primary: use it in LinkedIn */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Start using LinkedIn Helper</CardTitle>
            <CardDescription>
              Open LinkedIn and click <strong>Suggest</strong> on any post. Sign in only if prompted.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
              <ol className="list-decimal pl-5 space-y-1">
                <li>Open LinkedIn feed</li>
                <li>
                  Click <strong>Suggest</strong> on a post
                </li>
                <li>The sidebar opens automatically</li>
              </ol>
            </div>

            <Button asChild className="w-full">
              <a href="https://www.linkedin.com/feed/" target="_blank" rel="noreferrer">
                Open LinkedIn <ArrowRight className="ml-2 h-4 w-4" />
              </a>
            </Button>

            <Button variant="ghost" className="w-full" onClick={() => navigate("/")}>
              Go to homepage
            </Button>
          </CardContent>
        </Card>

        <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm text-muted-foreground mb-6">
          If you already confirmed your email and have the extension installed, you should be signed in automatically.
        </div>

        {/* Secondary: web sign-in if needed */}
        <Card>
          <CardHeader>
            <CardTitle>Sign in (if needed)</CardTitle>
            <CardDescription>
              You can sign in here if you have not signed in to the LinkedIn Helper extension. If you’re already signed
              in, you can ignore this and go straight to LinkedIn.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              {status === "signed_in" ? (
                <>
                  <CheckCircle2 className="h-5 w-5 text-green-500" />
                  <span className="text-sm">
                    Signed in as <strong>{signedInEmail}</strong>
                  </span>
                </>
              ) : (
                <span className="text-sm text-muted-foreground">Not signed in</span>
              )}
            </div>

            {status === "signed_out" ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@email.com"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>

                <Button className="w-full" onClick={signIn} disabled={busy || !email || !password}>
                  {busy ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Signing in…
                    </>
                  ) : (
                    "Sign in"
                  )}
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <Button variant="outline" className="w-full" onClick={signOut} disabled={busy}>
                  Sign out everywhere
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
