/** StudyPilot — window.StudyPilot. React 18+ components; load tokens.css and bundle.css first. */
import * as React from 'react';

export type IllustrationName = "book" | "clock" | "cards" | "plane" | "trophy" | "bulb" | "target" | "notebook" | "quiz" | "video" | "link" | "assignment" | "heart" | "bell" | "phone" | "student" | "mentor";
export interface IllustrationProps {
  name: IllustrationName;
  /** px. @default 96 */
  size?: number;
  /** Play the art's own loop (hands turn, plane flies…). */
  animated?: boolean;
  /** Slow 5s bob. */
  float?: boolean;
  /** Avatar disc; false removes it. @default true */
  background?: boolean;
  /** Accessible name; omit when decorative. */
  label?: string;
  className?: string;
}
export interface CountUpProps {
  value: number;
  from?: number;
  /** ms. @default 900 */
  duration?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

export type IconName = "book-open" | "map" | "layers" | "library" | "chevron-right" | "chevron-left" | "chevron-down" | "x" | "check" | "plus" | "upload" | "search" | "flame" | "clock" | "sun" | "moon" | "lightbulb" | "file-text" | "link" | "target" | "graduation-cap" | "rotate-ccw" | "copy" | "chart-column" | "pause" | "play" | "circle-alert" | "info" | "cloud-off" | "cloud" | "refresh-cw" | "notebook-pen" | "house" | "calendar-days" | "trophy" | "timer" | "filter" | "arrow-right" | "monitor" | "save" | "user" | "mail" | "lock" | "eye" | "eye-off" | "heart" | "log-out" | "bell" | "settings" | "pencil" | "shield-check" | "languages" | "camera" | "circle-check" | "globe" | "share" | "smartphone" | "download" | "square-plus" | "party-popper" | "bell-ring" | "sparkles" | "menu" | "arrow-up-right" | "maximize-2" | "minimize-2" | "bookmark" | "message-square" | "panel-left" | "panel-right" | "a-large-small" | "send" | "reply" | "thumbs-up" | "list" | "highlighter" | "ellipsis" | "book-marked" | "list-checks";
export interface IconProps {
  name: IconName;
  /** px. @default 16 */
  size?: number;
  /** @default 1.75 */
  strokeWidth?: number;
  /** Accessible name; omit for decorative icons. */
  label?: string;
  className?: string;
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual role. @default "primary" */
  variant?: "primary" | "sun" | "secondary" | "ghost" | "danger";
  /** 36px · 44px · 52px. @default "md" */
  size?: "sm" | "md" | "lg";
  /** Leading Icon name, e.g. "plus". */
  icon?: IconName;
  /** Trailing Icon name, e.g. "chevron-right". */
  iconEnd?: IconName;
  fullWidth?: boolean;
  /** Spinner + disabled + aria-busy. */
  loading?: boolean;
  /** Renders an <a> instead of a <button>. */
  href?: string;
}

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  /** Accessible name — required. */
  label: string;
  /** @default "ghost" */
  variant?: "ghost" | "secondary" | "primary";
  size?: "sm" | "md";
}

export interface LogoProps {
  /** @default "md" */
  size?: "sm" | "md" | "lg";
  /** Show the Moubaru wordmark. @default true */
  wordmark?: boolean;
  href?: string;
  className?: string;
}

export interface PanelProps extends React.HTMLAttributes<HTMLElement> {
  /** @default "sage" */
  tone?: "sage" | "sunken" | "lilac" | "sun" | "primary-soft";
  title?: React.ReactNode;
  eyebrow?: React.ReactNode;
  description?: React.ReactNode;
  /** Right-aligned header slot (an IconButton, a Button). */
  actions?: React.ReactNode;
  /** @default 2 */
  headingLevel?: 2 | 3 | 4;
  as?: keyof JSX.IntrinsicElements;
}

export interface CardProps extends React.HTMLAttributes<HTMLElement> {
  /** @default "flat" */
  surface?: "flat" | "outlined" | "elevated";
  padding?: "sm" | "md";
  as?: keyof JSX.IntrinsicElements;
}

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** @default "neutral" */
  tone?: "mastered" | "competent" | "developing" | "not-assessed" | "danger" | "primary" | "neutral" | "solid";
  icon?: IconName;
}

export interface MasteryBadgeProps {
  /** 0–100; 0 or undefined = Not assessed. */
  score?: number;
  /** Force a band instead of deriving it. */
  band?: "mastered" | "competent" | "developing" | "not-assessed";
  /** @default true */
  showScore?: boolean;
  className?: string;
}

export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  icon?: IconName;
}

export interface PersonaTagProps {
  /** @default "lilac" */
  tone?: "lilac" | "primary";
  /** @default "none" */
  pointer?: "left" | "right" | "none";
  children: React.ReactNode;
  className?: string;
}

export interface StarburstProps {
  /** @default "lilac" */
  tone?: "lilac" | "sun" | "coral" | "primary" | "sage";
  /** px. @default 64 */
  size?: number;
  icon?: IconName;
  label?: string;
  children?: React.ReactNode;
  className?: string;
}

export interface StatCardProps {
  value: React.ReactNode;
  label: React.ReactNode;
  /** Starburst icon; ignored when illustration is set. */
  icon?: IconName;
  /** Sticker art in place of the starburst. */
  illustration?: IllustrationName;
  animated?: boolean;
  /** @default "lilac" */
  tone?: "lilac" | "sun" | "coral" | "primary" | "sage";
  size?: number;
  className?: string;
}

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Render a textarea (5 rows). */
  multiline?: boolean;
  rows?: number;
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  icon?: IconName;
}

export interface SegmentedControlProps {
  options: (string | { value: string; label: React.ReactNode })[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Accessible group name. */
  label?: string;
  fullWidth?: boolean;
  className?: string;
}

export interface OptionCardProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Keycap letter, e.g. "A". */
  letter: string;
  /** @default "idle" */
  state?: "idle" | "selected" | "correct" | "incorrect" | "dimmed";
}

export interface DropzoneProps {
  title?: React.ReactNode;
  browseLabel?: string;
  onBrowse?: () => void;
  /** File name shown in a cobalt pill. */
  file?: string;
  hint?: React.ReactNode;
  className?: string;
}

export interface ProgressBarProps {
  /** 0–100 */
  value: number;
  label?: React.ReactNode;
  /** @default true */
  showValue?: boolean;
  tone?: "primary" | "mastered" | "competent" | "developing" | "not-assessed" | "sun";
  /** 4px track. */
  thin?: boolean;
  className?: string;
}

export interface ProgressRingProps {
  value: number;
  /** Sweep in from 0 on mount. @default true */
  animateOnMount?: boolean;
  /** px. @default 96 */
  size?: number;
  stroke?: number;
  tone?: "primary" | "auto" | "mastered" | "competent" | "developing";
  sublabel?: React.ReactNode;
  /** Accessible name. @default "Progress" */
  label?: string;
  children?: React.ReactNode;
  className?: string;
}

export interface StepProgressProps {
  /** @default 3 */
  steps?: number;
  /** 1-based. */
  current: number;
  label?: string;
  className?: string;
}

export interface NoticeBannerProps {
  /** @default "info" */
  tone?: "info" | "success" | "offline" | "error";
  title?: React.ReactNode;
  icon?: IconName;
  onDismiss?: () => void;
  children?: React.ReactNode;
  className?: string;
}

export interface EmptyStateProps {
  /** Built-in placeholder: art, title, sentence and action for that list. */
  kind?: "notes" | "quizzes" | "sources" | "assignments";
  title?: React.ReactNode;
  description?: React.ReactNode;
  /** Sticker art; takes precedence over icon. */
  illustration?: IllustrationName;
  /** Starburst icon when no illustration. */
  icon?: IconName;
  /** @default "sun" */
  tone?: "lilac" | "sun" | "coral" | "primary" | "sage";
  /** Replaces the kind's button. */
  action?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  /** Float + loop the art. @default true */
  animated?: boolean;
  size?: number;
  className?: string;
}

export interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  radius?: number | string;
  className?: string;
}

export interface CalloutProps {
  /** @default "objective" */
  tone?: "objective" | "mistake" | "tip";
  title?: React.ReactNode;
  icon?: IconName;
  children?: React.ReactNode;
  className?: string;
}

export interface SheetProps {
  open?: boolean;
  title: React.ReactNode;
  onClose?: () => void;
  footer?: React.ReactNode;
  /** Render in place without the fixed overlay. */
  inline?: boolean;
  children?: React.ReactNode;
  className?: string;
}

export interface MobileNavItem { id: string; label: string; icon: IconName; href?: string; }
export interface MobileNavProps {
  /** @default Today · Roadmap · Review · Vault */
  items?: MobileNavItem[];
  active?: string;
  defaultActive?: string;
  onChange?: (id: string, event: React.MouseEvent) => void;
  className?: string;
}

export interface TopBarProps {
  title?: React.ReactNode;
  onBack?: () => void;
  backLabel?: string;
  leading?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export interface AppHeaderProps {
  links?: { label: string; href?: string; current?: boolean }[];
  homeHref?: string;
  actions?: React.ReactNode;
  className?: string;
}

export interface FocusPillProps {
  /** "mm:ss" */
  time: string;
  paused?: boolean;
  className?: string;
}

export interface TopicRowProps {
  title: React.ReactNode;
  meta?: React.ReactNode;
  icon?: IconName;
  /** 48px sticker art in place of the starburst. */
  illustration?: IllustrationName;
  animated?: boolean;
  tone?: "lilac" | "sun" | "coral" | "primary" | "sage";
  badge?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export interface RoadmapTopic { title: string; status?: "completed" | "active" | "upcoming"; minutes?: number; score?: number; action?: React.ReactNode; }
export interface RoadmapProps {
  modules: { title: string; topics: RoadmapTopic[] }[];
  className?: string;
}

export interface FlashcardProps {
  front: React.ReactNode;
  back: React.ReactNode;
  /** Small label on the front. */
  deck?: string;
  flipped?: boolean;
  defaultFlipped?: boolean;
  onFlip?: (flipped: boolean) => void;
  className?: string;
}

export interface RatingDockProps {
  /** Current interval in days. @default 1 */
  interval?: number;
  onRate?: (rating: "again" | "hard" | "good" | "easy") => void;
  className?: string;
}

export interface CodeBlockProps {
  code: string;
  language?: string;
  className?: string;
}

export interface PortalFrameProps {
  /** @default true */
  framed?: boolean;
  height?: number | string;
  children?: React.ReactNode;
  className?: string;
}

export declare function masteryBand(score?: number): "mastered" | "competent" | "developing" | "not-assessed";
export declare function nextIntervals(days?: number): { again: string; hard: string; good: string; easy: string };
export declare const Button: React.FC<ButtonProps>;
export declare const IconButton: React.FC<IconButtonProps>;
export declare const Icon: React.FC<IconProps>;
export declare const Logo: React.FC<LogoProps>;
export declare const Panel: React.FC<PanelProps>;
export declare const Card: React.FC<CardProps>;
export declare const Badge: React.FC<BadgeProps>;
export declare const MasteryBadge: React.FC<MasteryBadgeProps>;
export declare const Chip: React.FC<ChipProps>;
export declare const PersonaTag: React.FC<PersonaTagProps>;
export declare const Starburst: React.FC<StarburstProps>;
export declare const StatCard: React.FC<StatCardProps>;
export declare const Input: React.FC<InputProps>;
export declare const SegmentedControl: React.FC<SegmentedControlProps>;
export declare const OptionCard: React.FC<OptionCardProps>;
export declare const Dropzone: React.FC<DropzoneProps>;
export declare const ProgressBar: React.FC<ProgressBarProps>;
export declare const ProgressRing: React.FC<ProgressRingProps>;
export declare const StepProgress: React.FC<StepProgressProps>;
export declare const NoticeBanner: React.FC<NoticeBannerProps>;
export declare const EmptyState: React.FC<EmptyStateProps>;
export declare const Skeleton: React.FC<SkeletonProps>;
export declare const Callout: React.FC<CalloutProps>;
export declare const Sheet: React.FC<SheetProps>;
export declare const MobileNav: React.FC<MobileNavProps>;
export declare const TopBar: React.FC<TopBarProps>;
export declare const AppHeader: React.FC<AppHeaderProps>;
export declare const FocusPill: React.FC<FocusPillProps>;
export declare const TopicRow: React.FC<TopicRowProps>;
export declare const Roadmap: React.FC<RoadmapProps>;
export declare const Flashcard: React.FC<FlashcardProps>;
export declare const RatingDock: React.FC<RatingDockProps>;
export declare const CodeBlock: React.FC<CodeBlockProps>;
export declare const PortalFrame: React.FC<PortalFrameProps>;
export declare const Illustration: React.FC<IllustrationProps>;
export declare const CountUp: React.FC<CountUpProps>;
export interface SourceCardProps {
  type: "note" | "quiz" | "video" | "link" | "assignment";
  title?: React.ReactNode;
  /** After the kind label: "PDF · 3 pages", "youtube.com", "Algebra". */
  meta?: React.ReactNode;
  detail?: React.ReactNode;
  status?: "ready" | "processing" | "failed" | "due" | "overdue" | "done" | "new";
  statusLabel?: string;
  /** Video length on the thumbnail, "12:40". */
  duration?: string;
  kindLabel?: string;
  action?: React.ReactNode;
  href?: string;
  onClick?: () => void;
  /** Skeleton text while loading or adding. */
  placeholder?: boolean;
  className?: string;
}
export declare const SourceCard: React.FC<SourceCardProps>;
export type ThemeMode = "light" | "dark" | "system";
export interface ThemeSwitcherProps {
  value?: ThemeMode;
  /** @default the saved mode, else "system" */
  defaultValue?: ThemeMode;
  onChange?: (mode: ThemeMode) => void;
  /** localStorage key; null to skip saving. @default "studypilot-theme" */
  storageKey?: string | null;
  /** Set data-theme on <html>. @default true */
  apply?: boolean;
  /** Icons only. */
  compact?: boolean;
  fullWidth?: boolean;
  label?: string;
  className?: string;
}
export interface SwitchProps {
  label: React.ReactNode;
  description?: React.ReactNode;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (on: boolean) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
}
export interface AvatarProps {
  /** Accessible name and initials. */
  name: string;
  illustration?: IllustrationName;
  /** @default "lilac" */
  tone?: "lilac" | "sun" | "primary";
  /** px. @default 48 */
  size?: number;
  onEdit?: () => void;
  /** Online dot. */
  status?: boolean;
  className?: string;
}
export interface PasswordInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  /** 0 Too short · 1 Weak · 2 Okay · 3 Strong */
  strength?: 0 | 1 | 2 | 3;
}
export interface SaveBarProps {
  /** @default "dirty" */
  state?: "idle" | "dirty" | "saving" | "saved" | "error";
  onSave?: () => void;
  onDiscard?: () => void;
  message?: string;
  saveLabel?: string;
  className?: string;
}
export interface ToastProps {
  /** @default "success" */
  tone?: "success" | "info" | "error";
  icon?: IconName;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
  className?: string;
}
export interface ProfileUser {
  name: string;
  email?: string;
  avatar?: IllustrationName;
  role?: string;
  plan?: string;
  synced?: boolean;
  details?: [string, React.ReactNode][];
  stats?: [number | string, string][];
}
export interface ProfileCardProps { user: ProfileUser; onEdit?: () => void; onEditPhoto?: () => void; className?: string; }
export interface FooterProps {
  /** @default "rishicreates26" */
  author?: string;
  authorHref?: string;
  links?: { label: string; href?: string }[];
  /** Replaces the copyright line. */
  note?: React.ReactNode;
  year?: number;
  className?: string;
}
export declare const ThemeSwitcher: React.FC<ThemeSwitcherProps> & { apply(mode: ThemeMode): "light" | "dark"; read(key?: string): ThemeMode };
export declare const Switch: React.FC<SwitchProps>;
export declare const Avatar: React.FC<AvatarProps>;
export declare const PasswordInput: React.FC<PasswordInputProps>;
export declare const SaveBar: React.FC<SaveBarProps>;
export declare const Toast: React.FC<ToastProps>;
export declare const ProfileCard: React.FC<ProfileCardProps>;
export declare const Footer: React.FC<FooterProps>;
export declare function applyTheme(mode: ThemeMode): "light" | "dark";
export interface MinutesPickerProps {
  value?: number;
  /** @default 30 */
  defaultValue?: number;
  onChange?: (minutes: number) => void;
  /** Quick picks. @default [15, 30, 45, 60] */
  options?: number[];
  /** @default 10 */
  min?: number;
  /** @default 120 */
  max?: number;
  /** Show "Your plan: N days". @default true */
  showPlan?: boolean;
  className?: string;
}
export interface ConfettiProps {
  /** @default 28 */
  count?: number;
  active?: boolean;
  /** Repeat forever (previews only). */
  loop?: boolean;
  /** Seconds over which pieces start. @default 1.6 */
  spread?: number;
  className?: string;
}
export interface NotificationItemProps {
  title: React.ReactNode;
  body?: React.ReactNode;
  time?: string;
  unread?: boolean;
  illustration?: IllustrationName;
  icon?: IconName;
  tone?: "lilac" | "sun" | "coral" | "primary" | "sage";
  action?: React.ReactNode;
  href?: string;
  onClick?: () => void;
  className?: string;
}
export interface LanguageOption { code: string; label: string; short: string; }
export interface LanguageSwitcherProps {
  /** @default English · हिन्दी · ଓଡ଼ିଆ */
  languages?: LanguageOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (code: string) => void;
  /** @default "studypilot-lang"; null to skip saving */
  storageKey?: string | null;
  /** Set lang on <html>. @default true */
  apply?: boolean;
  compact?: boolean;
  fullWidth?: boolean;
  label?: string;
  className?: string;
}
export interface InstallPromptProps {
  /** "ios" shows the Safari steps instead of a button. @default "android" */
  platform?: "android" | "ios" | "desktop";
  onInstall?: () => void;
  onDismiss?: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  installLabel?: string;
  className?: string;
}
export declare const MinutesPicker: React.FC<MinutesPickerProps> & { planDays(minutes: number): number };
export declare const Confetti: React.FC<ConfettiProps>;
export declare const NotificationItem: React.FC<NotificationItemProps>;
export declare const LanguageSwitcher: React.FC<LanguageSwitcherProps>;
export declare const InstallPrompt: React.FC<InstallPromptProps>;
/** Stated plan length: 900 ÷ minutes, kept between 10 and 60 days. */
export declare function planDays(minutes: number): number;
export type SceneName = "home" | "signin" | "signout";
export interface SceneProps {
  name: SceneName;
  /** Animate plane, clouds, steam, stars. @default true */
  animated?: boolean;
  /** Fill the container width. @default true */
  fluid?: boolean;
  /** px when fluid is false. @default 480 */
  width?: number;
  /** Sticker shadow offset, px. @default 3 */
  shadow?: number;
  label?: string;
  className?: string;
}
export interface WebLink { label: string; href?: string; current?: boolean; }
/** Website only. */
export interface WebNavProps {
  links?: WebLink[];
  /** Right side: Sign in / Get started buttons. */
  actions?: React.ReactNode;
  /** Extra items at the bottom of the mobile drawer. */
  drawerActions?: React.ReactNode;
  homeHref?: string;
  /** Show the compact ThemeSwitcher. @default true */
  themeSwitcher?: boolean;
  theme?: ThemeMode;
  applyTheme?: boolean;
  storageKey?: string | null;
  className?: string;
}
/** Website only. */
export interface WebHeroProps {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  note?: React.ReactNode;
  /** @default "home" */
  scene?: SceneName;
  sceneLabel?: string;
  /** Replace the scene. */
  art?: React.ReactNode;
  className?: string;
}
/** Website only. */
export interface FeatureGridProps {
  features: { illustration: IllustrationName; title: React.ReactNode; body: React.ReactNode; tone?: "sage" | "lilac" | "sky" | "sun" | "coral" }[];
  className?: string;
}
/** Website only. */
export interface WebStepsProps { steps: { title: React.ReactNode; body: React.ReactNode }[]; className?: string; }
/** Website only. */
export interface CtaBandProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** @default "plane" */
  illustration?: IllustrationName;
  className?: string;
}
/** Website only. */
export interface WebFooterProps {
  tagline?: React.ReactNode;
  brandExtra?: React.ReactNode;
  columns?: { title: string; links: { label: string; href?: string }[] }[];
  author?: string;
  authorHref?: string;
  note?: React.ReactNode;
  className?: string;
}
/** Website only. */
export interface WebAuthLayoutProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** @default "signin" */
  scene?: SceneName;
  quote?: React.ReactNode;
  quoteBy?: React.ReactNode;
  topRight?: React.ReactNode;
  homeHref?: string;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}
export declare const Scene: React.FC<SceneProps> & { names: SceneName[] };
export declare const WebNav: React.FC<WebNavProps>;
export declare const WebHero: React.FC<WebHeroProps>;
export declare const FeatureGrid: React.FC<FeatureGridProps>;
export declare const WebSteps: React.FC<WebStepsProps>;
export declare const CtaBand: React.FC<CtaBandProps>;
export declare const WebFooter: React.FC<WebFooterProps>;
export declare const WebAuthLayout: React.FC<WebAuthLayoutProps>;
/** Desktop app only (≥1024px). */
export interface DesktopShellProps {
  sidebar: React.ReactNode;
  /** Right rail; hidden under 1280px. May be a function of { focus, setFocus }. */
  rail?: React.ReactNode | ((ctx: { focus: boolean; setFocus(v: boolean): void }) => React.ReactNode);
  railLabel?: string;
  /** Hide sidebar and rail. */
  focus?: boolean;
  defaultFocus?: boolean;
  onFocusChange?: (focus: boolean) => void;
  /** @default 100dvh */
  height?: number | string;
  children?: React.ReactNode | ((ctx: { focus: boolean; setFocus(v: boolean): void }) => React.ReactNode);
  className?: string;
}
export interface SideNavItem { id: string; label: string; icon: IconName; href?: string; count?: number; }
export interface SideNavProps {
  /** @default Today · Roadmap · Review · Library · Notifications */
  items?: SideNavItem[];
  active?: string;
  onNavigate?: (id: string) => void;
  outline?: React.ReactNode;
  outlineTitle?: string;
  /** Above the user card, e.g. a ProgressBar. */
  footer?: React.ReactNode;
  user?: { name: string; avatar?: IllustrationName; meta?: string; href?: string };
  homeHref?: string;
  className?: string;
}
export interface LessonOutlineProps {
  items: { id: string; label: string; status?: "done" | "active" | "upcoming"; href?: string }[];
  active?: string;
  onSelect?: (id: string) => void;
  className?: string;
}
export interface ReaderToolbarProps {
  crumbs?: string[];
  onToggleSidebar?: () => void;
  depth?: string;
  onDepthChange?: (depth: string) => void;
  /** FocusPill "mm:ss". */
  time?: string;
  paused?: boolean;
  fontSize?: "sm" | "md" | "lg";
  onFontSize?: (size: "sm" | "md" | "lg") => void;
  bookmarked?: boolean;
  onBookmark?: () => void;
  focus?: boolean;
  onFocus?: () => void;
  className?: string;
}
export interface KeyTermsProps { terms: [string, React.ReactNode][]; title?: string; className?: string; }
export interface CommentItem { name: string; avatar?: IllustrationName; time?: string; quote?: React.ReactNode; text: React.ReactNode; mentor?: boolean; likes?: number; }
export interface CommentThreadProps {
  comments?: CommentItem[];
  /** @default "Comments" — use "My notes" for private notes. */
  title?: string;
  hideTitle?: boolean;
  placeholder?: string;
  hint?: React.ReactNode;
  onSubmit?: (text: string) => void;
  className?: string;
}
export interface SuggestionListProps {
  items: { illustration?: IllustrationName; kind: string; title: React.ReactNode; reason?: React.ReactNode; href?: string; onClick?: () => void }[];
  title?: string;
  hideTitle?: boolean;
  className?: string;
}
export declare const DesktopShell: React.FC<DesktopShellProps>;
export declare const SideNav: React.FC<SideNavProps>;
export declare const LessonOutline: React.FC<LessonOutlineProps>;
export declare const ReaderToolbar: React.FC<ReaderToolbarProps>;
export declare const KeyTerms: React.FC<KeyTermsProps>;
export declare const CommentThread: React.FC<CommentThreadProps>;
export declare const SuggestionList: React.FC<SuggestionListProps>;
export declare const LogoMark: React.FC<{ size?: number }>;
