"use client";

import { useLayoutEffect, useRef } from "react";
import { useServerInsertedHTML } from "next/navigation";

const APPLY_THEME = `
(function () {
  try {
    var stored = localStorage.getItem("theme");
    var dark = stored ? stored === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.classList.toggle("dark", dark);
  } catch (e) {}
})();
`;

/**
 * Applies the saved or system theme before anything is painted.
 *
 * The script only goes into the server's HTML. For a "not found" page Next.js
 * builds the whole document again in the browser, where scripts don't run and
 * the class would be lost, so the effect applies the theme there.
 */
export default function ThemeInit() {
  const inserted = useRef(false);

  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script dangerouslySetInnerHTML={{ __html: APPLY_THEME }} />;
  });

  useLayoutEffect(() => {
    try {
      const stored = localStorage.getItem("theme");
      const dark = stored ? stored === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
      document.documentElement.classList.toggle("dark", dark);
    } catch {
      // localStorage unavailable (private mode, etc.): keep the default theme
    }
  }, []);

  return null;
}
