"use client";

import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Dropzone, Input, NoticeBanner, SegmentedControl } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { AppSheet } from "@/components/shell/sheet";
import { api, unwrap } from "@/lib/api/client";
import { errorMessage } from "@/lib/api/errors";
import { qk } from "@/lib/api/queries";
import { ACCEPT, MAX_UPLOAD_MB } from "./sources";

type Kind = "notes" | "link" | "assignment";

/** Add notes (paste or upload), a video or article link, or an assignment with its due date. */
export function AddSourceSheet({ open, onClose, initialKind = "notes" }: { open: boolean; onClose: () => void; initialKind?: Kind }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [kind, setKind] = useState<Kind>(initialKind);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [due, setDue] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  function reset() {
    setTitle("");
    setText("");
    setUrl("");
    setDue("");
    setFile(null);
    setFieldError(null);
  }

  const save = useMutation({
    mutationFn: async () => {
      if (kind === "link") {
        return unwrap(api.POST("/api/v1/documents/link", { body: { url: url.trim(), title: title.trim() || null } }));
      }
      const docKind = kind === "assignment" ? "assignment" : "note";
      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("kind", docKind);
        if (title.trim()) fd.append("title", title.trim());
        if (due) fd.append("due_date", due);
        return unwrap(
          api.POST("/api/v1/documents/file", {
            body: {} as never,
            bodySerializer: () => fd,
          }),
        );
      }
      return unwrap(api.POST("/api/v1/documents/text", { body: { title: title.trim(), text, kind: docKind, due_date: due || null } }));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.documents });
      toast({ message: kind === "link" ? "Link saved. We're reading it now." : "Saved. We're reading it now." });
      reset();
      onClose();
    },
    onError: (e) => setFieldError(errorMessage(e)),
  });

  function pick(f?: File | null) {
    setFieldError(null);
    if (!f) return;
    if (f.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setFieldError(`Files can be up to ${MAX_UPLOAD_MB} MB.`);
      return;
    }
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
  }

  const valid =
    kind === "link"
      ? /^https?:\/\/\S+\.\S+/.test(url.trim())
      : kind === "assignment"
        ? title.trim().length > 0 && (!!file || text.trim().length > 0)
        : !!file || (title.trim().length > 0 && text.trim().length > 0);

  const cta = { notes: "Add notes", link: "Save link", assignment: "Add assignment" }[kind];
  const dropzone = (label: string) => (
    <>
      <input ref={fileInput} type="file" accept={ACCEPT} className="app-file" onChange={(e) => pick(e.target.files?.[0])} />
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          pick(e.dataTransfer.files?.[0]);
        }}
      >
        <Dropzone title={label} file={file?.name} onBrowse={() => fileInput.current?.click()} hint={`PDF, Word, text or a photo, up to ${MAX_UPLOAD_MB} MB`} />
      </div>
      {file ? (
        <div>
          <Button size="sm" variant="ghost" icon="x" onClick={() => setFile(null)}>Remove file</Button>
        </div>
      ) : null}
    </>
  );

  return (
    <AppSheet
      open={open}
      title="Add source"
      onClose={onClose}
      footer={[
        <Button key="c" variant="secondary" onClick={onClose}>Cancel</Button>,
        <Button key="a" icon="plus" disabled={!valid} loading={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "Saving…" : cta}
        </Button>,
      ]}
    >
      <SegmentedControl
        label="Kind of source"
        fullWidth
        value={kind}
        onChange={(v) => {
          setKind(v as Kind);
          setFieldError(null);
        }}
        options={[
          { value: "notes", label: "Notes" },
          { value: "link", label: "Video / link" },
          { value: "assignment", label: "Assignment" },
        ]}
      />
      {fieldError ? <NoticeBanner tone="error">{fieldError}</NoticeBanner> : null}
      {kind === "notes" ? (
        <>
          <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Chapter 4 — Index laws" maxLength={300} />
          {file ? null : (
            <Input label="Your notes" multiline rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste your class notes here…" hint="Or upload a file below" />
          )}
          {dropzone("Drag a PDF or photo of your notes here")}
        </>
      ) : kind === "link" ? (
        <>
          <Input label="Link" icon="link" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtube.com/watch?v=…" hint="YouTube, Khan Academy or any article" />
          <Input label="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Index laws explained" maxLength={300} />
        </>
      ) : (
        <>
          <Input label="Assignment" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Algebra worksheet 3" maxLength={300} />
          <Input label="Due" type="date" value={due} onChange={(e) => setDue(e.target.value)} hint="Shows what's due first" />
          {file ? null : <Input label="Questions or instructions" multiline rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the worksheet text, or upload it below" />}
          {dropzone("Drag the worksheet here")}
        </>
      )}
    </AppSheet>
  );
}
