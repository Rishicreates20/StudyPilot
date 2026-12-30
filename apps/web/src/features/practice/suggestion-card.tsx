"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Icon } from "@/components/ds";
import { isDemo } from "@/lib/env";
import { usePracticeSuggestion } from "@/lib/api/queries";
import { dismissSuggestion, suggestionDismissed } from "./drafts";

/** Today's nudge to practise coding. Only learners whose profile is about computer science ever see it. */
export function PracticeSuggestionCard() {
  const router = useRouter();
  // Read after mount: the server can't see this device's "Not now".
  const [hidden, setHidden] = useState(true);
  useEffect(() => setHidden(suggestionDismissed()), []);
  const s = usePracticeSuggestion(!isDemo && !hidden);
  if (isDemo || hidden || !s.data?.suggested) return null;
  return (
    <Card surface="outlined" padding="sm">
      <div className="app-row" style={{ gap: 14, alignItems: "flex-start" }}>
        <span className="practice-badge" aria-hidden="true"><Icon name="code" size={22} /></span>
        <div className="app-stack app-stack--sm" style={{ flex: 1 }}>
          <strong>Practise coding problems</strong>
          <p className="app-p app-muted">
            {s.data.reason ? `Your profile says ${s.data.reason}, so here are` : "Here are"} short problems in Python, C++
            and C, checked on real tests. Good prep for placement coding rounds.
          </p>
          <div className="app-row" style={{ gap: 8 }}>
            <Button size="sm" iconEnd="chevron-right" onClick={() => router.push("/practice")}>Start practising</Button>
            <Button size="sm" variant="ghost" onClick={() => { dismissSuggestion(); setHidden(true); }}>Not now</Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
