import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { AlertCircle, CheckCircle2, Loader2, Mail } from "lucide-react";
import { toast } from "sonner";

type Status = "loading" | "success" | "error" | "expired";

export default function AuthCallback() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [isResending, setIsResending] = useState(false);

  useEffect(() => {
    (async () => {
      let didPostSession = false;

      const postSessionToExtension = async () => {
        if (didPostSession) return;
        didPostSession = true;

        try {
          const { data } = await supabase.auth.getSession();
          const session = data?.session;

          if (session?.access_token && session?.refresh_token) {
            window.postMessage(
              {
                type: "VSC_AUTH_SESSION",
                access_token: session.access_token,
                refresh_token: session.refresh_token,
                email: session.user?.email ?? null,
              },
              window.location.origin,
            );
          }
        } catch {
          // best-effort only
        }
      };

      try {
        const url = new URL(window.location.href);
        const hashParams = new URLSearchParams((url.hash || "").replace(/^#/, ""));
        const queryParams = url.searchParams;

        const errorCode =
          hashParams.get("error_code") ||
          queryParams.get("error_code") ||
          hashParams.get("error") ||
          queryParams.get("error") ||
          null;

        const errorDescription = hashParams.get("error_description") || queryParams.get("error_description") || "";

        if (errorCode) {
          const desc = errorDescription || "Authentication failed.";
          const isExpired =
            errorCode === "otp_expired" ||
            desc.toLowerCase().includes("expired") ||
            desc.toLowerCase().includes("used");
          setErrorMessage(desc);
          setStatus(isExpired ? "expired" : "error");
          return;
        }

        // already signed in?
        const existing = await supabase.auth.getSession();
        if (existing.data?.session) {
          await postSessionToExtension();
          setStatus("success");
          return;
        }

        // PKCE: ?code=
        const code = queryParams.get("code");
        if (code) {
          const { data, error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            setErrorMessage(error.message);
            setStatus("error");
            return;
          }
          if (data.session) {
            await postSessionToExtension();
            setStatus("success");
            return;
          }
        }

        // Implicit: #access_token=...&refresh_token=...
        const accessToken = hashParams.get("access_token");
        const refreshToken = hashParams.get("refresh_token");

        if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) {
            setErrorMessage(error.message);
            setStatus("error");
            return;
          }

          await postSessionToExtension();
          setStatus("success");
          return;
        }

        setErrorMessage("No valid authentication parameters found.");
        setStatus("error");
      } catch (e: any) {
        setErrorMessage(e?.message || "Unexpected error");
        setStatus("error");
      }
    })();
  }, []);

  const handleResendConfirmation = async () => {
    const storedEmail = localStorage.getItem("pendingConfirmationEmail");
    if (!storedEmail) {
      toast.error("Please sign up again to resend confirmation.");
      navigate("/");
      return;
    }

    setIsResending(true);
    try {
      const { error } = await supabase.auth.resend({ type: "signup", email: storedEmail });
      if (error) toast.error(error.message);
      else toast.success("Confirmation email sent! Please check your inbox.");
    } catch {
      toast.error("Failed to resend confirmation email");
    } finally {
      setIsResending(false);
    }
  };

  if (status === "success") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="max-w-lg w-full text-center space-y-6">
          <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
            If your extension is installed, you’re now signed in automatically.
          </div>

          <div className="flex justify-center">
            <CheckCircle2 className="h-14 w-14 text-green-500" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">Email confirmed — Welcome to LinkedIn Helper</h1>
            <p className="text-muted-foreground">
              Open LinkedIn and click <strong>Suggest</strong> on any post. Sign in only if prompted.
            </p>
          </div>

          <div className="rounded-lg border p-4 text-left">
            <div className="text-sm text-muted-foreground">
              <div className="font-medium text-foreground">What to do next</div>
              <ul className="list-disc pl-5 mt-2 space-y-1">
                <li>
                  Click <strong>Open LinkedIn</strong> below
                </li>
                <li>
                  Click <strong>Suggest</strong> on any post
                </li>
              </ul>
            </div>
          </div>

          <div className="space-y-3">
            <Button asChild className="w-full">
              <a href="https://www.linkedin.com/feed/" target="_blank" rel="noreferrer">
                Open LinkedIn
              </a>
            </Button>

            <Button onClick={() => navigate("/extension/connect")} variant="secondary" className="w-full">
              Install / Connect Extension
            </Button>

            <Button variant="ghost" onClick={() => navigate("/")} className="w-full">
              Go to homepage
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (status === "expired" || status === "error") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="max-w-lg w-full text-center space-y-6">
          <div className="flex justify-center">
            <AlertCircle className="h-14 w-14 text-destructive" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">This confirmation link has expired</h1>
            <p className="text-muted-foreground">
              Confirmation links can only be used once or may expire after some time.
            </p>
            <p className="text-muted-foreground">You can request a new confirmation email below.</p>

            {errorMessage ? (
              <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm text-muted-foreground text-left">
                {errorMessage}
              </div>
            ) : null}
          </div>

          <div className="space-y-3">
            <Button onClick={handleResendConfirmation} disabled={isResending} className="w-full">
              {isResending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Mail className="mr-2 h-4 w-4" />
                  Send new confirmation email
                </>
              )}
            </Button>

            <Button onClick={() => navigate("/extension/connect")} variant="secondary" className="w-full">
              Install / Connect Extension
            </Button>

            <Button asChild variant="outline" className="w-full">
              <a href="https://www.linkedin.com/feed/" target="_blank" rel="noreferrer">
                Open LinkedIn
              </a>
            </Button>

            <Button variant="ghost" onClick={() => navigate("/")} className="w-full">
              Go to homepage
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background gap-3 p-4">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
      <div className="text-center space-y-1">
        <p className="text-muted-foreground">Signing you in…</p>
        <p className="text-xs text-muted-foreground">Just a moment.</p>
      </div>
    </div>
  );
}
