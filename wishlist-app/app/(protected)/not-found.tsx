import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Shown inside the normal layout, mostly for old links to lists that were deleted, closed or unshared. */
export default function NotFound() {
  return (
    <div className="text-center py-20">
      <div className="text-5xl mb-4">🔎</div>
      <h1 className="text-lg font-medium text-foreground">This page isn&apos;t here any more</h1>
      <p className="text-sm text-muted-foreground mt-1 max-w-sm mx-auto">
        The list may have been deleted or closed, or it&apos;s no longer shared with you. Anything you&apos;re giving is
        still in My Gifts.
      </p>
      <div className="flex justify-center gap-2 mt-6">
        <Button nativeButton={false} render={<Link href="/gifts" />}>
          My Gifts
        </Button>
        <Button variant="outline" nativeButton={false} render={<Link href="/dashboard" />}>
          People
        </Button>
      </div>
    </div>
  );
}
