import type { ReactNode } from "react";
import { AuthGate } from "@/components/shell/auth-gate";
import { PrivateRouteProvider } from "@/components/shell/desktop";

export default function PrivateLayout({ children }: { children: ReactNode }) {
  return (
    <PrivateRouteProvider>
      <AuthGate>{children}</AuthGate>
    </PrivateRouteProvider>
  );
}
