"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

interface Props {
  name: string;
  image: string | null | undefined;
  /** In pixels */
  size: number;
  className?: string;
}

/** Someone's picture, or their first letter when there is none or it doesn't load. Always goes next to their name. */
export default function Avatar({ name, image, size, className }: Props) {
  const [failedImage, setFailedImage] = useState<string | null>(null);

  if (image && failedImage !== image) {
    return (
      <img
        src={image}
        alt=""
        // Google sometimes refuses pictures requested with a referrer
        referrerPolicy="no-referrer"
        // It may have failed before React was there to hear about it
        ref={(img) => {
          if (img?.complete && img.naturalWidth === 0) setFailedImage(image);
        }}
        onError={() => setFailedImage(image)}
        style={{ width: size, height: size }}
        className={cn("shrink-0 rounded-full object-cover", className)}
      />
    );
  }

  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.5 }}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-full bg-primary font-semibold leading-none text-primary-foreground",
        className
      )}
    >
      {[...name.trim()][0]?.toUpperCase() ?? "?"}
    </span>
  );
}
