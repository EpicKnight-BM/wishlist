"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { FavouriteCopy } from "@/lib/gift-preferences";
import type { GiftPreference } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { IconX } from "@tabler/icons-react";
import GetFavourite from "./GetFavourite";

interface Props {
  personId: string;
  personName: string;
  currentUserId: string;
  preferences: GiftPreference[];
  /** The person themselves, or whoever manages their profile */
  canEdit: boolean;
  /** Empty for the person themselves */
  copies?: FavouriteCopy[];
  /** The person's lists the viewer can put a favourite on, best choice first */
  lists?: { id: string; title: string }[];
}

const KINDS = [
  {
    kind: "favourite",
    title: "💛 Always happy with",
    empty: "Things you never have enough of.",
    placeholder: "e.g. Spiced rum",
  },
  { kind: "avoid", title: "🚫 Please don't", empty: "Things you really don't need.", placeholder: "e.g. Christmas socks" },
] as const;

/** "Always happy with" and "Please don't", next to each other. */
export default function GiftHints({
  personId, personName, currentUserId, preferences, canEdit, copies = [], lists = [],
}: Props) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 items-start">
      {KINDS.map(({ kind, title, empty, placeholder }) => {
        const entries = preferences.filter((p) => p.kind === kind);
        return (
          <Card key={kind} size="sm">
            <CardContent className="space-y-3">
              <h3 className="font-semibold text-foreground">{title}</h3>
              {entries.length > 0 ? (
                <ul className="space-y-3">
                  {entries.map((entry) => (
                    <li key={entry.id} className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0 break-words text-sm text-foreground">{entry.name}</span>
                        {canEdit && <RemoveButton preference={entry} />}
                      </div>
                      {kind === "favourite" && (
                        <GetFavourite
                          favouriteId={entry.id}
                          personName={personName}
                          currentUserId={currentUserId}
                          copies={copies.filter((c) => c.favouriteId === entry.id)}
                          lists={lists}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{canEdit ? empty : "Nothing here yet."}</p>
              )}
              {canEdit && <AddForm personId={personId} kind={kind} placeholder={placeholder} label={title} />}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function RemoveButton({ preference }: { preference: GiftPreference }) {
  const router = useRouter();
  const supabase = createClient();
  const [loading, setLoading] = useState(false);

  async function handleRemove() {
    setLoading(true);
    await supabase.from("gift_preferences").delete().eq("id", preference.id);
    setLoading(false);
    router.refresh();
  }

  return (
    <Button
      variant="ghost"
      size="icon-xs"
      onClick={handleRemove}
      disabled={loading}
      title={`Remove ${preference.name}`}
      aria-label={`Remove ${preference.name}`}
    >
      <IconX />
    </Button>
  );
}

function AddForm({
  personId, kind, placeholder, label,
}: { personId: string; kind: GiftPreference["kind"]; placeholder: string; label: string }) {
  const router = useRouter();
  const supabase = createClient();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    setError(false);
    const { error: dbError } = await supabase
      .from("gift_preferences")
      .insert({ user_id: personId, kind, name: name.trim() });
    setLoading(false);
    if (dbError) {
      setError(true);
      return;
    }
    setName("");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-1">
      <div className="flex items-center gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={placeholder}
          maxLength={100}
          aria-label={label}
        />
        <Button type="submit" variant="outline" size="sm" disabled={loading || !name.trim()}>
          Add
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">That didn&apos;t work. Please try again.</p>}
    </form>
  );
}
