import type { DropzoneProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";
import { Starburst } from "./Starburst";

export function Dropzone({ title, browseLabel, onBrowse, file, hint, className }: DropzoneProps) {
  return (
    <div className={cx("sp-drop", className)}>
      <Starburst tone="lilac" icon="file-text" size={64} />
      {file ? <span className="sp-filepill"><Icon name="file-text" size={14} />{file}</span> : null}
      <p style={{ margin: 0 }}>{title || "Drag your files here to start uploading"}</p>
      <button type="button" className="sp-drop__browse sp-focus" onClick={onBrowse}>{browseLabel || "Browse files"}</button>
      {hint ? <p className="sp-field__hint" style={{ margin: 0 }}>{hint}</p> : null}
    </div>
  );
}
