"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { FavouriteCopy } from "@/lib/gift-preferences";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface Props {
  favouriteId: string;
  personName: string;
  currentUserId: string;
  copies: FavouriteCopy[];
  lists: { id: string; title: string }[];
}

/** Who is getting a favourite, and "I'll get this", which puts a copy on one of the person's lists. */
export default function GetFavourite({ favouriteId, personName, currentUserId, copies, lists }: Props) {
  const router = useRouter();
  const supabase = createClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Once per list is enough for one giver
  const mine = copies.filter((c) => c.giverId === currentUserId).map((c) => c.wishlistId);
  const open = lists.filter((l) => !mine.includes(l.id));

  async function handleGet(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setLoading(true);
    setError(null);
    const { error: dbError } = await supabase.rpc("claim_favourite", {
      p_favourite_id: favouriteId,
      p_wishlist_id: selected,
    });
    setLoading(false);
    if (dbError) {
      setError(
        dbError.message.includes("FAVOURITE_GONE")
          ? `${personName} just removed this.`
          : "That didn't work. Please try again."
      );
      return;
    }
    setSelected(null);
    router.refresh();
  }

  return (
    <div className="space-y-1.5">
      {copies.map((c) => (
        <p key={c.giverId + c.wishlistId} className="text-xs text-muted-foreground">
          <strong className="text-foreground">{c.giverId === currentUserId ? "You" : c.giverName}</strong>{" "}
          {c.bought ? "bought this" : c.giverId === currentUserId ? "are getting this" : "is getting this"}
          {c.occasion && ` for ${c.occasion}`}
          {c.bought && " ✅"}
        </p>
      ))}

      {selected === null ? (
        open.length > 0 && (
          <Button variant="outline" size="xs" onClick={() => setSelected(open[0].id)}>
            I&apos;ll get this
          </Button>
        )
      ) : (
        <form onSubmit={handleGet} className="bg-muted border border-border p-3 space-y-2">
          <p className="text-xs text-foreground">Which wishlist is it for?</p>
          <Select
            items={Object.fromEntries(open.map((l) => [l.id, l.title]))}
            value={selected}
            onValueChange={(v) => v && setSelected(v)}
          >
            <SelectTrigger size="sm" className="w-full" aria-label="Wishlist">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {open.map((l) => (
                <SelectItem key={l.id} value={l.id}>{l.title}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Goes there as a secret gift from you. {personName} won&apos;t see it.
          </p>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => { setSelected(null); setError(null); }}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" size="xs" disabled={loading}>
              I&apos;ll get this
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
