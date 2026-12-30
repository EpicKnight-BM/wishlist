"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconUsers, IconListDetails, IconGift, IconBulb, IconUsersGroup } from "@tabler/icons-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/dashboard", label: "People", icon: IconUsers, activeFor: ["/dashboard", "/people"] },
  { href: "/wishlists", label: "Wishlists", icon: IconListDetails, activeFor: ["/wishlists"] },
  { href: "/gifts", label: "Gifts", icon: IconGift, activeFor: ["/gifts"] },
  { href: "/items", label: "Items", icon: IconBulb, activeFor: ["/items"] },
  { href: "/groups", label: "Groups", icon: IconUsersGroup, activeFor: ["/groups"] },
];

/** Bottom tab bar for phones and small tablets. From the `md` breakpoint up, the links in the header take over. */
export default function MobileNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Main"
      className="md:hidden fixed bottom-0 inset-x-0 z-10 bg-background border-t border-border pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="grid grid-cols-5">
        {TABS.map(({ href, label, icon: Icon, activeFor }) => {
          // /wishlists/[id] is often someone else's list, so only the index counts as "Wishlists"
          const active = activeFor.some(
            (path) => pathname === path || (path !== "/wishlists" && pathname.startsWith(`${path}/`))
          );
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 h-16 text-[11px]",
                  active ? "text-primary-text font-semibold" : "text-muted-foreground"
                )}
              >
                <Icon className="size-6" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
