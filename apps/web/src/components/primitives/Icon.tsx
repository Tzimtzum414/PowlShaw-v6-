import {
  AlertTriangle,
  AlignLeft,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Bold,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code,
  Code2,
  Columns2,
  Copy,
  Download,
  Eye,
  EyeOff,
  Feather,
  FileText,
  Heading2,
  Heart,
  History,
  Image,
  Inbox,
  Italic,
  KeyRound,
  Layers,
  LayoutGrid,
  Link2,
  List,
  Lock,
  LogOut,
  Maximize2,
  Menu,
  MessageSquare,
  Minimize2,
  Music,
  PanelLeft,
  PanelRight,
  Plus,
  Quote,
  Redo2,
  RotateCcw,
  Search,
  Send,
  Share2,
  Shield,
  Shuffle,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
  UserCheck,
  X,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";

const ICON_REGISTRY = {
  "alert-triangle": AlertTriangle,
  "align-left": AlignLeft,
  "arrow-down": ArrowDown,
  "arrow-left": ArrowLeft,
  "arrow-right": ArrowRight,
  "arrow-up": ArrowUp,
  "arrow-up-right": ArrowUpRight,
  bold: Bold,
  bookmark: Bookmark,
  "book-open": BookOpen,
  check: Check,
  "chevron-down": ChevronDown,
  "chevron-left": ChevronLeft,
  "chevron-right": ChevronRight,
  code: Code,
  "code-2": Code2,
  "columns-2": Columns2,
  copy: Copy,
  download: Download,
  eye: Eye,
  "eye-off": EyeOff,
  feather: Feather,
  "file-text": FileText,
  "heading-2": Heading2,
  heart: Heart,
  history: History,
  image: Image,
  inbox: Inbox,
  italic: Italic,
  "key-round": KeyRound,
  layers: Layers,
  "layout-grid": LayoutGrid,
  "link-2": Link2,
  list: List,
  lock: Lock,
  "log-out": LogOut,
  "maximize-2": Maximize2,
  menu: Menu,
  "message-square": MessageSquare,
  "minimize-2": Minimize2,
  music: Music,
  "panel-left": PanelLeft,
  "panel-right": PanelRight,
  plus: Plus,
  quote: Quote,
  "redo-2": Redo2,
  "rotate-ccw": RotateCcw,
  search: Search,
  send: Send,
  "share-2": Share2,
  shield: Shield,
  shuffle: Shuffle,
  "sliders-horizontal": SlidersHorizontal,
  "trash-2": Trash2,
  "undo-2": Undo2,
  upload: Upload,
  "user-check": UserCheck,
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
