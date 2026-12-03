// Runs in the browser before the app starts. A no-op unless NEXT_PUBLIC_SENTRY_DSN is set.
import { initClientMonitoring } from "@/lib/monitoring";

initClientMonitoring();
