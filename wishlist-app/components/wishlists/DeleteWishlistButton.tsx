"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface Props {
  wishlistId: string;
  title: string;
  itemCount: number;
  /** False for a child's list you manage */
  isForYou: boolean;
}

/** Hints when something on the list is already bought, never when it's only claimed. Givers keep their gifts either way. */
export default function DeleteWishlistButton({ wishlistId, title, itemCount, isForYou }: Props) {
  const router = useRouter();
  const supabase = createClient();
  const [open, setOpen] = useState(false);
  const [bought, setBought] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleOpen() {
    setLoading(true);
    setError(null);
    const { data, error: checkError } = await supabase.rpc("wishlist_has_bought_items", {
      p_wishlist_id: wishlistId,
    });
    setLoading(false);
    if (checkError) {
      setError("Couldn't check this list. Please try again.");
      return;
    }
    setBought(Boolean(data));
    setOpen(true);
  }

  async function handleDelete() {
    setLoading(true);
    setError(null);
    const { error: dbError } = await supabase.rpc("delete_wishlist", { p_wishlist_id: wishlistId });
    if (dbError) {
      setError("Couldn't delete this list. Please try again.");
      setLoading(false);
      return;
    }
    router.push("/wishlists");
    router.refresh();
  }

  return (
    <>
      <Button variant="ghost" size="sm" onClick={handleOpen} disabled={loading}>
        Delete list
      </Button>
      {error && !open && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this list?</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm text-foreground">
            <p>
              <strong>{title}</strong>
              {itemCount > 0 && ` and the ${itemCount === 1 ? "item" : `${itemCount} items`} on it`} will be gone for
              good.
            </p>
            {bought && (
              <p className="bg-muted border border-border p-3">
                {isForYou
                  ? "🎁 Someone may already have something on this list for you."
                  : "🎁 Someone has already bought something on this list."}
              </p>
            )}
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={loading} className="flex-1">
              Keep it
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={loading} className="flex-1">
              {loading ? "Deleting…" : bought ? "Delete anyway" : "Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
