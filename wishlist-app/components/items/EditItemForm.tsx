"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { lastCurrency, rememberCurrency } from "@/lib/money";
import type { Item } from "@/lib/types";
import CurrencySelect from "./CurrencySelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface Props {
  item: Item;
  /** False when editing something that isn't for you, e.g. a child's item or a secret gift */
  isForYou: boolean;
  onClose: () => void;
}

export default function EditItemForm({ item, isForYou, onClose }: Props) {
  const router = useRouter();
  const supabase = createClient();
  const id = useId();
  const [name, setName] = useState(item.name);
  const [description, setDescription] = useState(item.description ?? "");
  const [price, setPrice] = useState(item.price?.toString() ?? "");
  // Without a price, the saved currency was never really chosen
  const [currency, setCurrency] = useState(() => (item.price == null ? lastCurrency() : item.currency));
  const [quantity, setQuantity] = useState(String(item.quantity));
  const [url, setUrl] = useState(item.url ?? "");
  const [getByLabel, setGetByLabel] = useState(item.get_by_label ?? "");
  const [confirmBought, setConfirmBought] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Any further edit needs checking again
  const edit = (set: (value: string) => void) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    set(e.target.value);
    setConfirmBought(false);
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    setError(null);

    const next = {
      name: name.trim(),
      description: description.trim() || null,
      price: price ? parseFloat(price) : null,
      currency,
      quantity: parseInt(quantity, 10) || 1,
      url: url.trim() || null,
      get_by_label: getByLabel.trim() || null,
    };

    if (!confirmBought) {
      // A new price or "get by" doesn't make a bought gift wrong, so those never ask
      const differentThing =
        next.name !== item.name || next.description !== item.description || next.url !== item.url;
      const fewer = next.quantity < item.quantity;

      if (differentThing || fewer) {
        const { data: bought, error: checkError } = await supabase.rpc("item_is_bought", {
          p_item_id: item.id,
          p_more_than: differentThing ? 0 : next.quantity,
        });
        if (checkError || bought) {
          if (checkError) setError("Couldn't save. Please try again.");
          else setConfirmBought(true);
          setLoading(false);
          return;
        }
      }
    }

    const { error: dbError } = await supabase
      .from("items")
      .update({ ...next, updated_at: new Date().toISOString() })
      .eq("id", item.id);

    setLoading(false);
    if (dbError) {
      setError("Couldn't save. Please try again.");
      return;
    }
    if (next.price !== null) rememberCurrency(currency);
    onClose();
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div>
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input id={`${id}-name`} autoFocus value={name} onChange={edit(setName)} required maxLength={200} />
      </div>
      <div>
        <Label htmlFor={`${id}-description`}>Description</Label>
        <Textarea
          id={`${id}-description`}
          value={description}
          onChange={edit(setDescription)}
          placeholder="Color, size, style…"
          rows={2}
        />
      </div>
      <div className="grid grid-cols-[1fr_4.5rem] gap-3">
        <div>
          <Label htmlFor={`${id}-price`}>Price</Label>
          <div className="flex gap-3">
            <Input id={`${id}-price`} type="number" min="0" step="0.01" value={price} onChange={edit(setPrice)} />
            <CurrencySelect value={currency} onChange={setCurrency} />
          </div>
        </div>
        <div>
          <Label htmlFor={`${id}-quantity`}>Quantity</Label>
          <Input id={`${id}-quantity`} type="number" min="1" value={quantity} onChange={edit(setQuantity)} required />
        </div>
      </div>
      <div>
        <Label htmlFor={`${id}-url`}>Link</Label>
        <Input id={`${id}-url`} type="url" value={url} onChange={edit(setUrl)} />
      </div>
      <div>
        <Label htmlFor={`${id}-getby`}>Get by</Label>
        <Input
          id={`${id}-getby`}
          value={getByLabel}
          onChange={edit(setGetByLabel)}
          placeholder="Christmas, My Birthday…"
          maxLength={80}
        />
      </div>

      {confirmBought && (
        <p role="alert" className="bg-muted border border-border p-3 text-sm text-foreground">
          {isForYou ? "🎁 Someone may already have this for you." : "🎁 Someone has already bought this."} Save anyway?
        </p>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}

      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={loading} className="flex-1">
          Cancel
        </Button>
        <Button type="submit" disabled={loading || !name.trim()} className="flex-1">
          {loading ? "Saving…" : confirmBought ? "Save anyway" : "Save"}
        </Button>
      </div>
    </form>
  );
}
