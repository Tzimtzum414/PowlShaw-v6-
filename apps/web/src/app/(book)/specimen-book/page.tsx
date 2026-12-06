import type { Metadata } from "next";
import { SPECIMEN_COPY } from "@/config/site-copy";
import { SpecimenBookReader } from "@/components/book/SpecimenBookReader";

export const metadata: Metadata = {
  title: SPECIMEN_COPY.bookWorkbench.pageTitle,
  robots: { index: false, follow: false },
};

/**
 * V6 `(book)` Pure Single-Column Golden Folio & Overlay Drawers Specimen (`02 §2.1–2.2`, `07 §3`, `D74`).
 * Verifies:
 * 1. `1280×800` + `[A+ 21px]`: single-column golden folio (`--measure-book`) + overlay drawers with zero horizontal overflow
 * 2. `390×844`: `48px` merged single-bar header + `sticky + transform` scroll collapse + `--shell-visible-h` anchor accuracy
 * 3. `20px` frameless translucent `MarginBubbleDrop` + `<Icon />` (`1.35px square/miter`, zero bare `lucide-react` import)
 */
export default function SpecimenBookPage() {
  return <SpecimenBookReader />;
}
