# Wishlist

Group gift-list app where wishlist owners never see who claimed what — so surprises stay surprises, and gift-givers can still coordinate to avoid duplicate gifts.

## How it works

- **People** — the home page: everyone you share at least one group with. Open a person to see the wishlists of theirs you can view
- **Groups** — permanent groups (family, friends, coworkers) for recurring occasions, joined via invite code. Groups are the sharing mechanism, not the browsing one: group pages are pure admin (members + invite code)
- **Wishlists** — owned by one user, shared with any number of groups. A wishlist page shows who else it's shared with, grouped by group, so givers can coordinate. A list with an occasion date closes 30 days after it: received items go, the rest move back to the owner's loose items
- **General wishlist** — everyone, children's profiles included, starts with one. It has no date, can't be deleted, and is shared with every group they join; they can take it out of a group
- **Gift hints** — "Always happy with" and "Please don't", for everyone who shares a group with the person. "I'll get this" on a favourite puts a copy on one of the person's lists as a secret gift, already claimed; the favourite itself never changes
- **Items** — things someone wants, with an optional price in any of the supported currencies, a link and a quantity. They're on a wishlist, or loose in My Items, which only the owner sees. The owner can star what they want most, and press "I got this" when they have something
- **Claims** — a giver presses "I'll get this" and later "I bought it", and can add a short note. Everyone else who can see the list sees who is getting what, except the owner, who sees none of it. When the owner is about to remove, change or tick off something already bought, they only get a hint that someone may already have it. If an item is removed, its givers keep it in My Gifts; if it's edited, they see what changed. Someone who loses access to a list loses their claims on it, except for what they've already bought
- **Secret gift items** — items other members add for someone, hidden from that person entirely. Since they can't tick it off, the giver presses "I gave it" in My Gifts
- **Emails** — givers hear when a gift changes, is removed or is no longer needed (one email, an hour after the owner's last change), when they lose access to a group, and a week before an occasion if something is still unbought. Owners are reminded to tick off what they got. Owners are never told anything about claims. Each person can switch emails off in Settings. Off until switched on, see below

### Navigation

The app is organized around people rather than groups:

```
/dashboard            People — everyone you share a group with
/people/[userId]      One person's wishlists and gift hints (404 unless you share a group)
/wishlists/[id]       A wishlist: items, claims, and its "Shared with" section
/groups               Your groups (nav link)
/groups/[groupId]     Group admin — members + invite code
/wishlists            Your own wishlists and gift hints — create, and share into groups
/gifts                My Gifts — everything you're giving, across all lists
/items                Your items, and those of any child profile you manage
/settings             Which emails you get
/unsubscribe          Opened from an email, works signed out
```

A viewer only ever sees the groups they themselves belong to in a wishlist's "Shared with" section, so a wishlist shared with two unrelated circles never exposes one to the other.

## Tech stack

- [Next.js](https://nextjs.org/) 16 (App Router, Turbopack) + React 19 + TypeScript
- [Supabase](https://supabase.com/) — Postgres, Auth (Google OAuth), Row Level Security
- [Tailwind CSS](https://tailwindcss.com/) v4 — configured in CSS via `app/globals.css`, no `tailwind.config.js`
- [shadcn/ui](https://ui.shadcn.com/) (Base UI primitives, `base-sera` style) — components live in `components/ui/`, configured via `components.json`

## Getting started

### 1. Install dependencies

```bash
cd wishlist-app
npm install
```

### 2. Set up Supabase

Create a project at [supabase.com](https://supabase.com), then run the migrations in `wishlist-app/supabase/migrations/` against it, in order (via the SQL editor or the Supabase CLI). Some of them schedule jobs with the `pg_cron` extension, and the email one also uses `pg_net`.

Enable Google as an OAuth provider under **Authentication → Providers**.

### 3. Configure environment variables

```bash
cp .env.local.example .env.local
```

Fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` from your Supabase project's **Settings → API**.

To send group invitation emails, also set `RESEND_API_KEY` from [resend.com/api-keys](https://resend.com/api-keys). Until you verify your own domain in Resend, the default `onboarding@resend.dev` sender only delivers to the address your Resend account is registered with — set `RESEND_FROM_EMAIL` to an address on your verified domain to reach anyone else. Without a key the rest of the app works fine; only the "Invite by email" button reports that it isn't configured.

#### Switch on notification emails

These need the site to be online, because the database calls it to send them. Until then nothing is queued or sent.

1. Verify your domain in Resend and set `RESEND_API_KEY` and `RESEND_FROM_EMAIL` on the website
2. Set `NEXT_PUBLIC_SITE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `EMAIL_SENDER_SECRET` (a long random string) there too
3. Run this in Supabase, with your address and the same secret:

```sql
update public.email_settings
set enabled = true, site_url = 'https://your-site', secret = 'the same secret';
```

To stop all of them again, set `enabled = false`.

### 4. Run the dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Project structure

```
wishlist-app/
  app/
    (protected)/     # routes that require a signed-in user, sharing one layout (header/nav)
      dashboard/       groups/         items/         people/        wishlists/
    login/           auth/            # unauthenticated routes
    globals.css      Tailwind import + shadcn @theme tokens (light + dark)
    layout.tsx       fonts + pre-hydration dark mode script
  components/
    ui/               shadcn components (Button, Input, Select, Dialog, Card, ...)
    theme/            ThemeToggle (light/dark switch)
    ...               app components, grouped by feature
  lib/
    supabase/         browser/server Supabase clients
    types.ts           Database types
  supabase/
    migrations/       SQL migrations, applied in order
```

## Data model

- A wishlist can belong to multiple groups via the `wishlist_groups` join table.
- Items can be unattached (`wishlist_id IS NULL`) — a user's personal pool before assigning them to a wishlist.
- Claims are global to a wishlist, not per-group: if a wishlist is shared with several groups, members of any of them see the same claim state.
- There is no "contacts" or "friends" table — the People list is derived at read time from shared `group_members` rows, so group membership remains the single source of truth for who can see what.
- Visibility and claim-hiding rules are enforced at the database level via Postgres RLS policies (see the migrations).
