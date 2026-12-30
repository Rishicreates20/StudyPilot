import { NoticeBanner } from "@/components/ds";

/** Shown while the code runner is switched off or unreachable, so Run and Submit don't look broken. */
export function JudgeOfflineNotice() {
  return (
    <NoticeBanner tone="offline" title="Running code is off for now">
      You can read every problem and write your solution. It&apos;s kept on this device, and Run and Submit come back
      as soon as the code runner is online.
    </NoticeBanner>
  );
}
