import type { LucideIcon } from "lucide-react";
import {
  ArrowRight, ArrowUpRight, Bell, BellRing, BookOpen, CalendarDays, Camera, ChartColumn, Check, ChevronDown,
  ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Clock, Cloud, CloudOff, Copy, Download, Eye, EyeOff,
  FileText, Filter, Flame, Globe, GraduationCap, Heart, House, Info, Languages, Layers, Library, Lightbulb, Link,
  Lock, LogOut, Mail, Map, Menu, Monitor, Moon, NotebookPen, PartyPopper, Pause, Pencil, Play, Plus, RefreshCw,
  RotateCcw, Save, Search, Settings, Share, ShieldCheck, Smartphone, Sparkles, SquarePlus, Sun, Target, Timer,
  Trophy, Upload, User, X, Maximize2, Minimize2, Bookmark, MessageSquare, PanelLeft, PanelRight, ALargeSmall, Send,
  Reply, ThumbsUp, List, Highlighter, Ellipsis, BookMarked, ListChecks, Users, UserPlus, ArrowUp, ArrowDown, Trash2,
  WifiOff, ListVideo, Square, Code,
} from "lucide-react";
import type { IconName, IconProps } from "../types";
import { cx } from "../utils";

/** Lucide icons under the design system's names (same set as the package's Icon). */
export const ICONS: Record<IconName, LucideIcon> = {
  "book-open": BookOpen, map: Map, layers: Layers, library: Library, "chevron-right": ChevronRight,
  "chevron-left": ChevronLeft, "chevron-down": ChevronDown, x: X, check: Check, plus: Plus, upload: Upload,
  search: Search, flame: Flame, clock: Clock, sun: Sun, moon: Moon, lightbulb: Lightbulb, "file-text": FileText,
  link: Link, target: Target, "graduation-cap": GraduationCap, "rotate-ccw": RotateCcw, copy: Copy,
  "chart-column": ChartColumn, pause: Pause, play: Play, "circle-alert": CircleAlert, info: Info,
  "cloud-off": CloudOff, cloud: Cloud, "refresh-cw": RefreshCw, "notebook-pen": NotebookPen, house: House,
  "calendar-days": CalendarDays, trophy: Trophy, timer: Timer, filter: Filter, "arrow-right": ArrowRight,
  monitor: Monitor, save: Save, user: User, mail: Mail, lock: Lock, eye: Eye, "eye-off": EyeOff, heart: Heart,
  "log-out": LogOut, bell: Bell, settings: Settings, pencil: Pencil, "shield-check": ShieldCheck,
  languages: Languages, camera: Camera, "circle-check": CircleCheck, globe: Globe, share: Share,
  smartphone: Smartphone, download: Download, "square-plus": SquarePlus, "party-popper": PartyPopper,
  "bell-ring": BellRing, sparkles: Sparkles, menu: Menu, "arrow-up-right": ArrowUpRight,
  "maximize-2": Maximize2, "minimize-2": Minimize2, bookmark: Bookmark, "message-square": MessageSquare,
  "panel-left": PanelLeft, "panel-right": PanelRight, "a-large-small": ALargeSmall, send: Send, reply: Reply,
  "thumbs-up": ThumbsUp, list: List, highlighter: Highlighter, ellipsis: Ellipsis, "book-marked": BookMarked,
  "list-checks": ListChecks, users: Users, "user-plus": UserPlus, "arrow-up": ArrowUp, "arrow-down": ArrowDown,
  "trash-2": Trash2, "wifi-off": WifiOff, "list-video": ListVideo, square: Square, code: Code,
};

/** Lucide line icon at a 1.75px stroke in currentColor. Decorative unless `label` is given. */
export function Icon({ name, size = 16, strokeWidth = 1.75, label, className }: IconProps) {
  const Glyph = ICONS[name];
  if (!Glyph) return null;
  return (
    <Glyph
      className={cx("sp-icon", className)}
      size={size}
      strokeWidth={strokeWidth}
      aria-hidden={label ? undefined : true}
      role={label ? "img" : undefined}
      aria-label={label}
    />
  );
}
Icon.names = Object.keys(ICONS) as IconName[];
