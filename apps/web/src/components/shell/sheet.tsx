"use client";

import type { ReactNode } from "react";
import { Sheet } from "@/components/ds";

/** A design-system Sheet kept to the portal's width on wide screens. */
export function AppSheet(props: { open: boolean; title: ReactNode; onClose: () => void; footer?: ReactNode; children?: ReactNode }) {
  return (
    <Sheet open={props.open} title={props.title} onClose={props.onClose} footer={props.footer} className="app-sheet">
      {props.children}
    </Sheet>
  );
}
