"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/auth";
import { Frame } from "@/components/shell/frame";
import { ScreenSkeleton } from "@/components/shell/states";

export default function Home() {
  const { session } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (session !== undefined) router.replace(session ? "/today" : "/sign-in");
  }, [session, router]);
  return (
    <Frame>
      <main className="app-main" style={{ paddingTop: 24 }}>
        <ScreenSkeleton />
      </main>
    </Frame>
  );
}
