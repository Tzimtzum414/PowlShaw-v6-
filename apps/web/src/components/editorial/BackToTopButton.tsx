"use client";

import { useRef, useSyncExternalStore } from "react";
import { useClientPathname } from "@/lib/ui/client-pathname";

function subscribeScroll(onStoreChange: () => void): () => void {
  window.addEventListener("scroll", onStoreChange, { passive: true });
  return () => {
    window.removeEventListener("scroll", onStoreChange);
  };
}

function getScrolledPastThreshold(): boolean {
  return typeof window !== "undefined" && window.scrollY > 360;
}

function getServerScrollSnapshot(): boolean {
  return false;
}

/**
 * Scroll-aware floating Back-to-Top control (modern-web-guidance `scroll-position-aware-elements`):
 * - Uses `useSyncExternalStore` over passive `scroll` listener for zero effect-cascading renders
 * - Circular minimal button matching PowlShaw paper-ink palette; hides cleanly on `/` & `/desk/editor*`
 * - Respects `prefers-reduced-motion: reduce`
 */
export function BackToTopButton() {
  const pathname = useClientPathname();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const scrolled = useSyncExternalStore(
    subscribeScroll,
    getScrolledPastThreshold,
    getServerScrollSnapshot,
  );

  const isHiddenRoute =
    pathname === "/" || pathname === "/desk/editor" || pathname.startsWith("/desk/editor/");

  if (isHiddenRoute || !scrolled) {
    return null;
  }

  const handleClick = () => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({
      top: 0,
      behavior: prefersReduced ? "auto" : "smooth",
    });
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={handleClick}
      aria-label="回到页顶"
      title="回到页顶"
      className="ps-back-to-top cursor-pointer"
    >
      <svg
        aria-hidden="true"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
        strokeLinejoin="miter"
        className="h-[17px] w-[17px]"
      >
        <path d="M6 6h12" />
        <path d="M12 19V9.5" />
        <path d="M7.5 14L12 9.5L16.5 14" />
      </svg>
    </button>
  );
}
