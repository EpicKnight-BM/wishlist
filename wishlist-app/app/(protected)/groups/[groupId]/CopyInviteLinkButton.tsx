"use client";

import { useEffect, useState } from "react";

interface Props {
  inviteCode: string;
}

export default function CopyInviteLinkButton({ inviteCode }: Props) {
  const [copied, setCopied] = useState(false);
  // Only shown when the browser won't let us copy
  const [link, setLink] = useState<string | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function handleCopy() {
    const url = `${window.location.origin}/groups/join?code=${encodeURIComponent(inviteCode)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setLink(null);
    } catch {
      setLink(url);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleCopy}
        className="text-xs text-primary-text hover:underline underline-offset-4 mt-1"
      >
        <span aria-live="polite">{copied ? "Copied ✓" : "Copy invite link"}</span>
      </button>
      {link && <p className="max-w-48 break-all select-all text-foreground">{link}</p>}
    </div>
  );
}
