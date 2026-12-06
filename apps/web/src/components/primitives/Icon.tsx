import {
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Download,
  Eye,
  Feather,
  FileText,
  Inbox,
  LayoutGrid,
  List,
  Lock,
  Menu,
  MessageSquare,
  PanelLeft,
  PanelRight,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Shuffle,
  SlidersHorizontal,
  X,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";

const ICON_REGISTRY = {
  "arrow-up-right": ArrowUpRight,
  bookmark: Bookmark,
  "book-open": BookOpen,
  check: Check,
  "chevron-down": ChevronDown,
  "chevron-left": ChevronLeft,
  "chevron-right": ChevronRight,
  "code-2": Code2,
  download: Download,
  eye: Eye,
  feather: Feather,
  "file-text": FileText,
  inbox: Inbox,
  "layout-grid": LayoutGrid,
  list: List,
  lock: Lock,
  menu: Menu,
  "message-square": MessageSquare,
  "panel-left": PanelLeft,
  "panel-right": PanelRight,
  plus: Plus,
  "rotate-ccw": RotateCcw,
  search: Search,
  "share-2": Share2,
  shuffle: Shuffle,
  "sliders-horizontal": SlidersHorizontal,
  x: X,
} as const satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICON_REGISTRY;

export interface IconProps extends Omit<
  LucideProps,
  "strokeLinecap" | "strokeLinejoin" | "strokeWidth"
> {
  name: IconName;
  size?: number;
  label?: string;
}

/**
 * V6 Mandatory Single-Entry Monochrome Icon Wrapper (`02 §6`, `D74`).
 * - Business components MUST NEVER import `lucide-react` directly (blocked by `verify-tokens-contrast.mjs`).
 * - Enforces `strokeWidth={1.35}`, `strokeLinecap="square"`, and `strokeLinejoin="miter"` on every icon.
 */
export function Icon({ name, size = 15, label, className = "", ...rest }: Readonly<IconProps>) {
  const LucideComponent = ICON_REGISTRY[name];
  return (
    <LucideComponent
      size={size}
      strokeWidth={1.35}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
      className={`ps-engraved-icon inline-block shrink-0 align-middle ${className}`.trim()}
      {...rest}
    />
  );
}
