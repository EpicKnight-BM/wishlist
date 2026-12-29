"use client";

import { createClient } from "@/lib/supabase/client";
import { safeNext } from "@/lib/safe-next";
import { Button } from "@/components/ui/button";

export default function LoginPage() {
  const supabase = createClient();

  async function signInWithGoogle() {
    // Carry ?next= (set by the proxy for invite links) through the OAuth round trip
    const next = safeNext(new URLSearchParams(location.search).get("next"));
    const callback = new URL("/auth/callback", location.origin);
    if (next) callback.searchParams.set("next", next);

    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: callback.toString(),
        // Otherwise Google silently reuses the last account, even after signing out here
        queryParams: { prompt: "select_account" },
      },
    });
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center space-y-8">
        {/* Logo / Title */}
        <div>
          <div className="text-6xl mb-4">🎁</div>
          <h1 className="text-4xl font-bold text-foreground">Wishlist</h1>
          <p className="mt-3 text-lg text-muted-foreground">
            Share what you want. Surprise guaranteed.
          </p>
        </div>

        {/* Feature bullets */}
        <ul className="text-left space-y-3 text-foreground bg-card rounded-2xl shadow-xs border border-border p-6">
          <li className="flex items-start gap-3">
            <span className="text-green-500 mt-0.5">✓</span>
            <span>Wishlist owners <strong>never</strong> see claim status — surprise preserved</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="text-green-500 mt-0.5">✓</span>
            <span>Gift givers coordinate to avoid duplicates</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="text-green-500 mt-0.5">✓</span>
            <span>Add secret gift items only other givers can see</span>
          </li>
        </ul>

        {/* Sign-in button */}
        <Button
          onClick={signInWithGoogle}
          variant="outline"
          size="lg"
          className="w-full"
        >
          <GoogleIcon />
          Sign in with Google
        </Button>

        <p className="text-xs text-muted-foreground">
          No password needed. We only store your name and email from Google.
        </p>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}
