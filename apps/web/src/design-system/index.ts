/**
 * The StudyPilot design system as typed React components (ported from studypilot-design-system/components/bundle.js).
 * Core works everywhere; App is phone-only; Desktop is the signed-in app at ≥1024px; Web is website-only. Never mix App and Web layout on one screen.
 */

// Core
export { Avatar } from "./core/Avatar";
export { Badge } from "./core/Badge";
export { Button } from "./core/Button";
export { Callout } from "./core/Callout";
export { Card } from "./core/Card";
export { Chip } from "./core/Chip";
export { CodeBlock } from "./core/CodeBlock";
export { Confetti } from "./core/Confetti";
export { CountUp } from "./core/CountUp";
export { Dropzone } from "./core/Dropzone";
export { EmptyState } from "./core/EmptyState";
export { Flashcard } from "./core/Flashcard";
export { FlashcardDeck } from "./core/FlashcardDeck";
export { Icon } from "./core/Icon";
export { IconButton } from "./core/IconButton";
export { Illustration } from "./core/Illustration";
export { Input } from "./core/Input";
export { LanguageSwitcher } from "./core/LanguageSwitcher";
export { Logo, LogoMark } from "./core/Logo";
export { MasteryBadge, masteryBand } from "./core/MasteryBadge";
export { MinutesPicker } from "./core/MinutesPicker";
export { NoticeBanner } from "./core/NoticeBanner";
export { NotificationItem } from "./core/NotificationItem";
export { OptionCard } from "./core/OptionCard";
export { Panel } from "./core/Panel";
export { PasswordInput } from "./core/PasswordInput";
export { PersonaTag } from "./core/PersonaTag";
export { ProfileCard } from "./core/ProfileCard";
export { ProgressBar } from "./core/ProgressBar";
export { ProgressRing } from "./core/ProgressRing";
export { RatingDock } from "./core/RatingDock";
export { Roadmap } from "./core/Roadmap";
export { SaveBar } from "./core/SaveBar";
export { Scene } from "./core/Scene";
export { SegmentedControl } from "./core/SegmentedControl";
export { Skeleton } from "./core/Skeleton";
export { SourceCard } from "./core/SourceCard";
export { Starburst } from "./core/Starburst";
export { StatCard } from "./core/StatCard";
export { StepProgress } from "./core/StepProgress";
export { Switch } from "./core/Switch";
export { ThemeSwitcher, applyTheme, readTheme } from "./core/ThemeSwitcher";
export { Toast } from "./core/Toast";
export { TopicRow } from "./core/TopicRow";

// App · phone-only shell
export { FocusPill } from "./app/FocusPill";
export { Footer } from "./app/Footer";
export { InstallPrompt } from "./app/InstallPrompt";
export { MobileNav } from "./app/MobileNav";
export { PortalFrame } from "./app/PortalFrame";
export { Sheet } from "./app/Sheet";
export { TopBar } from "./app/TopBar";

// Desktop · signed-in app at ≥1024px (replaces the phone frame)
export { CommentThread } from "./desktop/CommentThread";
export { DesktopShell } from "./desktop/DesktopShell";
export { KeyTerms } from "./desktop/KeyTerms";
export { LessonOutline } from "./desktop/LessonOutline";
export { ReaderToolbar } from "./desktop/ReaderToolbar";
export { SIDE_NAV_ITEMS, SideNav } from "./desktop/SideNav";
export { SuggestionList } from "./desktop/SuggestionList";

// Web · website-only
export { AppHeader } from "./web/AppHeader";
export { CtaBand } from "./web/CtaBand";
export { FeatureGrid } from "./web/FeatureGrid";
export { WebAuthLayout } from "./web/WebAuthLayout";
export { WebFooter } from "./web/WebFooter";
export { WebHero } from "./web/WebHero";
export { WebNav } from "./web/WebNav";
export { WebSteps } from "./web/WebSteps";

export { THEME_KEY, THEME_BOOT_SCRIPT } from "./theme-boot";
export { planDays, nextIntervals, type Rating } from "./plan";
export * from "./types";
