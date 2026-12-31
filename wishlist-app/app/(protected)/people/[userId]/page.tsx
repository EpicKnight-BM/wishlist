import { createClient } from "@/lib/supabase/server";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import Avatar from "@/components/Avatar";
import { Badge } from "@/components/ui/badge";
import GiftHints from "@/components/people/GiftHints";
import CreateWishlistForm from "@/components/wishlists/CreateWishlistForm";
import { loadFavouriteCopies, loadPreferences } from "@/lib/gift-preferences";

interface Props {
  params: Promise<{ userId: string }>;
}

export default async function PersonPage({ params }: Props) {
  const { userId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Not reachable from the people list (it excludes you), but guard direct URLs
  if (userId === user.id) redirect("/wishlists");

  // Visibility check: we must share at least one group
  const { data: myMemberships } = await supabase
    .from("group_members")
    .select("group_id")
    .eq("user_id", user.id);

  const myGroupIds = (myMemberships ?? []).map((m) => m.group_id);

  const { data: sharedMemberships } = myGroupIds.length
    ? await supabase
        .from("group_members")
        .select("group_id, groups(id, name)")
        .eq("user_id", userId)
        .in("group_id", myGroupIds)
    : { data: [] };

  if (!sharedMemberships || sharedMemberships.length === 0) notFound();

  const sharedGroups = sharedMemberships
    .map((m) => m.groups as unknown as { id: string; name: string })
    .filter(Boolean);

  const { data: person } = await supabase
    .from("users")
    .select("id, name, profile_image, managed_by_user_id")
    .eq("id", userId)
    .single();

  if (!person) notFound();

  const managedByMe = person.managed_by_user_id === user.id;

  // RLS scopes this to wishlists shared with a group I'm in
  const { data: wishlists } = await supabase
    .from("wishlists")
    .select("*, wishlist_groups(id, group_id, groups(id, name))")
    .eq("user_id", userId)
    .order("is_general", { ascending: true })
    .order("created_at", { ascending: false });

  const preferences = await loadPreferences(supabase, [userId]);
  const copies = await loadFavouriteCopies(supabase, preferences);

  // Where a favourite can go: the next occasion first, the general wishlist last
  const today = new Date().toISOString().slice(0, 10);
  const listsForFavourites = (wishlists ?? [])
    .filter((w) => !w.occasion_date || w.occasion_date >= today)
    .sort(
      (a, b) =>
        Number(a.is_general) - Number(b.is_general) ||
        (a.occasion_date ?? "9999").localeCompare(b.occasion_date ?? "9999")
    )
    .map((w) => ({ id: w.id, title: w.title }));

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <Link href="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">
          ← People
        </Link>
        <div className="flex items-center gap-3 mt-2">
          <Avatar name={person.name} image={person.profile_image} size={48} className="border border-border" />
          <div>
            <h1 className="text-2xl font-heading font-bold text-foreground uppercase tracking-wider">
              {person.name}
            </h1>
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              {managedByMe && <Badge variant="secondary">Managed by you</Badge>}
              <span className="text-xs text-muted-foreground">You&apos;re both in</span>
              {sharedGroups.map((g) => (
                <Badge key={g.id} variant="outline">{g.name}</Badge>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Their wishlists */}
      <section>
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
          Wishlists ({(wishlists ?? []).length})
        </h2>

        {(wishlists ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No wishlists shared with you yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {(wishlists ?? []).map((w) => {
              const wgEntries = (w.wishlist_groups ?? []) as {
                id: string;
                group_id: string;
                groups: { id: string; name: string };
              }[];

              return (
                <Link key={w.id} href={`/wishlists/${w.id}?from=${userId}`} className="h-full">
                  <Card size="sm" className="h-full hover:ring-ring/50 transition-all">
                    <CardContent>
                      <p className="font-semibold text-foreground">{w.title}</p>
                      {w.occasion_date && (
                        <p className="text-xs text-muted-foreground mt-1">
                          {new Date(w.occasion_date).toLocaleDateString()}
                        </p>
                      )}
                      {wgEntries.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {wgEntries.map((e) => (
                            <Badge key={e.id} variant="outline">{e.groups?.name ?? e.group_id}</Badge>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}

        {managedByMe && (
          <div className="max-w-sm mt-4">
            <CreateWishlistForm userId={userId} />
          </div>
        )}
      </section>

      {(managedByMe || preferences.length > 0) && (
        <section id="hints" className="scroll-mt-20">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Gift hints</h2>
          <p className="text-sm text-muted-foreground mt-0.5 mb-3">For when you don&apos;t know what to get.</p>
          <GiftHints
            personId={userId}
            personName={person.name}
            currentUserId={user.id}
            preferences={preferences}
            canEdit={managedByMe}
            copies={copies}
            lists={listsForFavourites}
          />
        </section>
      )}
    </div>
  );
}
