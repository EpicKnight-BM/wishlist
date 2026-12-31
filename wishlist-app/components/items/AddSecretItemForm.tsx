"use client";

import AddItemForm from "./AddItemForm";

interface Props {
  wishlistId: string;
  userId: string;
  ownerName: string;
  /** What the owner asked people not to give */
  avoid: string[];
}

// Thin wrapper so the wishlist page can import a semantically named component
export default function AddSecretItemForm({ wishlistId, userId, ownerName, avoid }: Props) {
  return (
    <div>
      <p className="text-xs text-muted-foreground mb-2">
        Secret items are hidden from the wishlist owner.
      </p>
      {avoid.length > 0 && (
        <p className="text-sm text-foreground mb-3 break-words">
          🚫 {ownerName} asks: please don&apos;t give <strong>{avoid.join(", ")}</strong>.
        </p>
      )}
      <AddItemForm wishlistId={wishlistId} userId={userId} isSecret={true} />
    </div>
  );
}
