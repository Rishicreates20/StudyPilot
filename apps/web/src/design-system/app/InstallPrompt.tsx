import type { InstallPromptProps } from "../types";
import { cx } from "../utils";
import { Button } from "../core/Button";
import { Icon } from "../core/Icon";
import { IconButton } from "../core/IconButton";
import { Illustration } from "../core/Illustration";

/** App only. After the first finished lesson; iPhone gets the Share → Add to Home Screen steps. */
export function InstallPrompt({ platform, onInstall, onDismiss, title, description, installLabel, className }: InstallPromptProps) {
  const ios = platform === "ios";
  return (
    <section className={cx("sp-install", className)} aria-labelledby="sp-install-t">
      {onDismiss ? <IconButton icon="x" label="Not now" size="sm" className="sp-install__close" onClick={onDismiss} /> : null}
      <div className="sp-install__art"><Illustration name="phone" size={96} animated /></div>
      <div className="sp-install__body">
        <h2 className="sp-install__title" id="sp-install-t">{title || "Add StudyPilot to your home screen"}</h2>
        <p className="sp-install__desc">{description || "Open it full screen like an app, one tap from your home screen."}</p>
        {ios ? (
          <ol className="sp-install__steps">
            <li>Tap <span className="sp-install__key"><Icon name="share" size={14} />Share</span> in Safari</li>
            <li>Choose <span className="sp-install__key"><Icon name="square-plus" size={14} />Add to Home Screen</span></li>
          </ol>
        ) : (
          <div className="sp-install__actions">
            <Button icon="download" onClick={onInstall}>{installLabel || "Install app"}</Button>
            {onDismiss ? <Button variant="ghost" onClick={onDismiss}>Not now</Button> : null}
          </div>
        )}
      </div>
    </section>
  );
}
