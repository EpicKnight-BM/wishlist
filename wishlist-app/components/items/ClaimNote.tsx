"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Props {
  claimId: string;
  note: string | null;
  /** Whose list it is: the one person who never sees the note */
  ownerName: string;
}

/** The short note a giver can leave on their own claim, for the other givers. */
export default function ClaimNote({ claimId, note, ownerName }: Props) {
  const router = useRouter();
  const supabase = createClient();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(false);
    const { error: dbError } = await supabase.from("claims").update({ notes: text.trim() || null }).eq("id", claimId);
    setLoading(false);
    if (dbError) {
      setError(true);
      return;
    }
    setEditing(false);
    router.refresh();
  }

  if (!editing) {
    return (
      <div className="text-xs text-muted-foreground">
        {note && <span className="break-words text-foreground">“{note}” </span>}
        <button
          type="button"
          onClick={() => { setText(note ?? ""); setEditing(true); }}
          className="underline underline-offset-4 hover:text-foreground"
        >
          {note ? "Edit note" : "Add a note"}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <Input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={200}
        placeholder="e.g. Getting the blue one"
        aria-label="Note for the other givers"
      />
      <p className="text-xs text-muted-foreground">The other givers see this. {ownerName} doesn&apos;t.</p>
      {error && <p role="alert" className="text-xs text-destructive">That didn&apos;t work. Please try again.</p>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="xs" onClick={() => setEditing(false)} disabled={loading}>
          Cancel
        </Button>
        <Button type="submit" size="xs" disabled={loading}>
          Save note
        </Button>
      </div>
    </form>
  );
}
