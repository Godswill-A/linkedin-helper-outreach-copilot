import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Chrome, Puzzle, Link2 } from "lucide-react";

const Index = () => {
  const navigate = useNavigate();

  useEffect(() => {
    // If Supabase drops tokens on the homepage (#access_token=...),
    // forward to /auth/callback so AuthCallback.tsx can handle it.
    const hash = window.location.hash || "";
    const search = window.location.search || "";

    const looksLikeSupabaseAuth =
      hash.includes("access_token=") ||
      hash.includes("refresh_token=") ||
      hash.includes("error=") ||
      hash.includes("error_code=") ||
      search.includes("code=") ||
      search.includes("error=") ||
      search.includes("error_code=");

    if (looksLikeSupabaseAuth) {
      navigate(`/auth/callback${search}${hash}`, { replace: true });
    }
  }, [navigate]);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Puzzle className="h-6 w-6 text-primary" />
            <span className="font-semibold text-foreground">LinkedIn Helper</span>
          </div>
          <nav className="flex items-center gap-4">
            <Link
              to="/extension/connect"
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Connect Extension
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <main className="container mx-auto px-4 py-16">
        <div className="max-w-2xl mx-auto text-center mb-12 space-y-5">
          <h1 className="text-4xl font-bold text-foreground">Start Using LinkedIn Helper</h1>

          <p className="text-lg text-muted-foreground">
            Open LinkedIn and click <strong>Suggest</strong> on any post. Sign in only if prompted.
          </p>

          <div className="flex justify-center gap-3 flex-wrap">
            <Button asChild className="min-w-[180px]">
              <a href="https://www.linkedin.com/feed/" target="_blank" rel="noreferrer">
                Open LinkedIn
              </a>
            </Button>

            <Button asChild variant="outline" className="min-w-[180px]">
              <Link to="/extension/connect">Install / Connect Extension</Link>
            </Button>
          </div>

          <div className="text-sm text-muted-foreground rounded-md border bg-muted/30 px-3 py-2 inline-block">
            If your extension is installed, you’ll be signed in automatically after confirming your email.
          </div>
        </div>

        {/* Cards */}
        <div className="grid md:grid-cols-2 gap-6 max-w-3xl mx-auto">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <Chrome className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-lg">Install the extension</CardTitle>
                  <CardDescription>So “Suggest” appears inside LinkedIn.</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
                <ol className="list-decimal pl-5 space-y-1">
                  <li>
                    Open <strong>chrome://extensions</strong>
                  </li>
                  <li>
                    Enable <strong>Developer mode</strong>
                  </li>
                  <li>
                    Click <strong>Load unpacked</strong> → select the <strong>/extension</strong> folder
                  </li>
                </ol>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <Link2 className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-lg">Connect if needed</CardTitle>
                  <CardDescription>Only if you’re prompted to sign in.</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                If you confirmed your email, the extension will usually detect your login automatically.
              </p>
              <Button asChild variant="outline" className="w-full">
                <Link to="/extension/connect">Install / Connect Extension</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
};

export default Index;
