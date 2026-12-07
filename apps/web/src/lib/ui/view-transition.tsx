"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useClientPathname } from "./client-pathname";

type ViewTransitionDoc = Document & {
  startViewTransition?: (callback: () => Promise<void> | void) => {
    finished: Promise<void>;
  };
};

/**
 * Bridge hook for programmatic SPA view transitions (`02 §R6`, `D26`, `D66`).
 * Primary declarative path uses React 19.3 `<ViewTransition>` + `<Link transitionTypes={['bird-return']}>`.
 * When imperative navigation is needed, resolves the `startViewTransition` callback inside `useLayoutEffect(pathname)`
 * and respects `prefers-reduced-motion: reduce`.
 */
export function useViewTransitionNavigate() {
  const router = useRouter();
  const pathname = usePathname();
  const pendingResolveRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    if (pendingResolveRef.current) {
      pendingResolveRef.current();
      pendingResolveRef.current = null;
    }
  }, [pathname]);

  const prefetch = useCallback(
    (href: string) => {
      router.prefetch(href);
    },
    [router],
  );

  const pushWithTransition = useCallback(
    (href: string, transitionTypes?: string[]) => {
      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const doc = typeof document !== "undefined" ? (document as ViewTransitionDoc) : null;

      if (reducedMotion || !doc?.startViewTransition) {
        router.push(href, transitionTypes ? { transitionTypes } : undefined);
        return;
      }

      const transition = doc.startViewTransition(
        () =>
          new Promise<void>((resolve) => {
            pendingResolveRef.current = resolve;
            router.push(href, transitionTypes ? { transitionTypes } : undefined);
            // Safety timeout in case navigation stays on identical route
            window.setTimeout(() => {
              if (pendingResolveRef.current === resolve) {
                pendingResolveRef.current = null;
                resolve();
              }
            }, 600);
          }),
      );

      void transition.finished.finally(() => {
        const mainHeading = document.querySelector<HTMLElement>("main h1");
        if (mainHeading) {
          if (!mainHeading.hasAttribute("tabindex")) {
            mainHeading.setAttribute("tabindex", "-1");
          }
          mainHeading.focus({ preventScroll: true });
        }
      });
    },
    [router],
  );

  return { prefetch, pushWithTransition };
}

/**
 * Cleans up open `[popover]` elements when Next.js 16 `<Activity mode="hidden">` or route changes occur (`02 §R6`).
 */
export function useRoutePopoverCleanup() {
  const pathname = useClientPathname();

  useEffect(() => {
    const openPopovers = document.querySelectorAll<HTMLElement>("[popover]");
    openPopovers.forEach((el) => {
      if (typeof el.hidePopover === "function" && el.matches(":popover-open")) {
        try {
          el.setAttribute("data-route-closing", "true");
          el.hidePopover();
        } catch {
          el.removeAttribute("data-route-closing");
        }
      }
    });
  }, [pathname]);
}
