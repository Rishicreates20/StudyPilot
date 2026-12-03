"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Toast } from "@/components/ds";

interface ToastInput {
  message: ReactNode;
  tone?: "success" | "info" | "error";
  actionLabel?: string;
  onAction?: () => void;
}
type ShowToast = (t: ToastInput | string) => void;

const ToastContext = createContext<ShowToast>(() => {});

/** One toast at a time, above the thumb zone, gone after four seconds. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(ToastInput & { id: number }) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback<ShowToast>((t) => {
    const input = typeof t === "string" ? { message: t } : t;
    if (timer.current) clearTimeout(timer.current);
    setToast({ ...input, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), input.actionLabel ? 6000 : 4000);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="app-toasts" aria-live="polite">
        {toast ? (
          <Toast
            key={toast.id}
            tone={toast.tone ?? "success"}
            actionLabel={toast.actionLabel}
            onAction={() => {
              toast.onAction?.();
              setToast(null);
            }}
          >
            {toast.message}
          </Toast>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
