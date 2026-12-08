import type { ReactNode } from "react";

/**
 * `/desk/editor*` Dedicated Sub-Layout (`04 §3.1`, `D74`):
 * Marks `data-shell="editor-studio"` so the enclosing `(editorial)` layout cleanly hides the
 * `58px` global masthead and colophon on initial SSR via `:has([data-shell="editor-studio"])`
 * (zero FOUC, zero CLS) while `EditorialHeader` also unmounts on client navigation.
 */
export default function DeskEditorLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div
      data-shell="editor-studio"
      data-zone="core"
      className="flex min-h-dvh flex-col bg-[var(--bg-page)] text-[var(--ink-primary)]"
    >
      {children}
    </div>
  );
}
