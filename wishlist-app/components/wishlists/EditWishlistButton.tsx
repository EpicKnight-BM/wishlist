"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { CLOSING_NOTE, todayForInput } from "@/lib/dates";
import type { Wishlist } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface Props {
  wishlist: Pick<Wishlist, "id" | "title" | "description" | "occasion_date" | "is_general">;
}

export default function EditWishlistButton({ wishlist }: Props) {
  const router = useRouter();
  const supabase = createClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleOpen() {
    setTitle(wishlist.title);
    setDescription(wishlist.description ?? "");
    setDate(wishlist.occasion_date ?? "");
    setError(null);
    setOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;

    // An old list can keep its date, but a new date can't be in the past
    if (date && date !== wishlist.occasion_date && date < todayForInput()) {
      setError("The date can't be in the past.");
      return;
    }

    setLoading(true);
    setError(null);
    const { error: dbError } = await supabase
      .from("wishlists")
      .update({
        title: title.trim(),
        description: description.trim() || null,
        occasion_date: date || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", wishlist.id);

    setLoading(false);
    if (dbError) {
      setError(
        dbError.message.includes("DATE_IN_PAST")
          ? "The date can't be in the past."
          : "Couldn't save. Please try again."
      );
      return;
    }
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={handleOpen}>
        Edit list
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit wishlist</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <Label htmlFor="wishlist-title">Title</Label>
              <Input id="wishlist-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} />
            </div>
            {wishlist.is_general ? (
              <p className="text-xs text-muted-foreground">
                This list is always there, so it has no date and can&apos;t be deleted. Make a new list for an occasion.
              </p>
            ) : (
              <div>
                <Label htmlFor="wishlist-date">Occasion date (optional)</Label>
                <Input
                  id="wishlist-date"
                  type="date"
                  min={todayForInput()}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
                {date && <p className="text-xs text-muted-foreground mt-1">{CLOSING_NOTE}</p>}
              </div>
            )}
            <div>
              <Label htmlFor="wishlist-description">Description (optional)</Label>
              <Textarea
                id="wishlist-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
              />
            </div>
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={loading} className="flex-1">
                Cancel
              </Button>
              <Button type="submit" disabled={loading || !title.trim()} className="flex-1">
                {loading ? "Saving…" : "Save"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
