import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, GiftPreference } from "@/lib/types";

/** Someone getting a favourite: a copy of it on one of the person's lists */
export interface FavouriteCopy {
  favouriteId: string;
  wishlistId: string;
  /** Null for the general wishlist, which isn't for anything in particular */
  occasion: string | null;
  giverId: string;
  giverName: string;
  bought: boolean;
}

/** "Always happy with" and "Please don't", for one or more people. */
export async function loadPreferences(
  supabase: SupabaseClient<Database>,
  userIds: string[]
): Promise<GiftPreference[]> {
  const { data } = await supabase
    .from("gift_preferences")
    .select("*")
    .in("user_id", userIds)
    .order("created_at", { ascending: true });
  return data ?? [];
}

/** Who is getting which favourite. The database never returns any of this to the person themselves. */
export async function loadFavouriteCopies(
  supabase: SupabaseClient<Database>,
  preferences: GiftPreference[]
): Promise<FavouriteCopy[]> {
  const ids = preferences.filter((p) => p.kind === "favourite").map((p) => p.id);
  if (ids.length === 0) return [];

  const { data } = await supabase
    .from("items")
    .select("from_favourite_id, wishlist_id, wishlists(title, is_general), claims(claimed_by_user_id, is_purchased, users(name))")
    .in("from_favourite_id", ids)
    .is("removed_at", null);

  const rows = (data ?? []) as unknown as {
    from_favourite_id: string;
    wishlist_id: string;
    wishlists: { title: string; is_general: boolean } | null;
    claims: { claimed_by_user_id: string; is_purchased: boolean; users: { name: string } | null }[];
  }[];

  return rows.flatMap((row) =>
    row.claims.map((claim) => ({
      favouriteId: row.from_favourite_id,
      wishlistId: row.wishlist_id,
      occasion: row.wishlists && !row.wishlists.is_general ? row.wishlists.title : null,
      giverId: claim.claimed_by_user_id,
      giverName: claim.users?.name ?? "Someone",
      bought: claim.is_purchased,
    }))
  );
}
