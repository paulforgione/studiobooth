import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Eye, Pencil, RotateCcw, Undo2, X } from "lucide-react";

export interface CopyEditEntry {
  id: string;
  key: string | null;
  tag: string;
  section: string;
  selector: string;
  before: string;
  after: string;
}

const STORAGE_KEY = "sb_copy_edits_app_v1";
const ENDPOINT = "/api/copy-edits";
const EDITABLE_SELECTOR =
  "h1, h2, h3, h4, h5, h6, p, li, summary, strong, small, label, button, a, span";
const SINGLE_LINE_TAGS = new Set(["H1", "H2", "H3", "H4", "H5", "H6", "BUTTON", "A", "SPAN", "STRONG", "SMALL", "SUMMARY"]);

function normalizeText(s: string): string {
  return s.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function hasDirectText(el: HTMLElement): boolean {
  for (let i = 0; i < el.childNodes.length; i++) {
    const n = el.childNodes[i];
    if (n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim().length > 0) {
      return true;
    }
  }
  return false;
}

function isEditableCandidate(el: HTMLElement): boolean {
  if (el.closest("[data-copy-editor-ui]")) return false;
  if (el.closest("svg")) return false;
  if (el.getAttribute("aria-hidden") === "true") return false;
  if (!hasDirectText(el)) return false;
  const hasBlockChild = Array.from(el.children).some((c) =>
    ["H1", "H2", "H3", "H4", "P", "DIV", "UL", "OL", "LI", "BUTTON", "A"].includes(c.tagName)
  );
  if (hasBlockChild) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  return true;
}

function buildSelector(el: HTMLElement): string {
  const parts: string[] = [];
  let cur: HTMLElement | null = el;
  while (cur && cur !== document.body && parts.length < 5) {
    let part = cur.tagName.toLowerCase();
    if (cur.id) {
      part += `#${cur.id}`;
      parts.unshift(part);
      break;
    }
    const cls = Array.from(cur.classList).slice(0, 2);
    if (cls.length) part += `.${cls.join(".")}`;
    const parent = cur.parentElement;
    if (parent) {
      const sameTag = Array.from(parent.children).filter((c) => c.tagName === cur!.tagName);
      if (sameTag.length > 1) part += `:nth-of-type(${sameTag.indexOf(cur) + 1})`;
    }
    parts.unshift(part);
    cur = cur.parentElement;
  }
  return parts.join(" > ");
}

function findSectionContext(el: HTMLElement): string {
  const sec = el.closest("aside, header, section, .modal-card, .viewport-stage, .history-strip");
  if (!sec) return "app";
  const cls = Array.from(sec.classList)[0];
  return cls || sec.tagName.toLowerCase();
}

export const DevCopyEditor: React.FC = () => {
  const [active, setActive] = useState(false);
  const [edits, setEdits] = useState<CopyEditEntry[]>([]);
  const [showDiff, setShowDiff] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [copied, setCopied] = useState(false);

  const elementMapRef = useRef<Map<string, HTMLElement>>(new Map());
  const editsRef = useRef<CopyEditEntry[]>([]);
  editsRef.current = edits;
  const saveTimerRef = useRef<number | null>(null);

  const persistEdits = useCallback(async (next: CopyEditEntry[]) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    setSaveState("saving");
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pageUrl: window.location.pathname + window.location.search,
          edits: next,
        }),
      });
      setSaveState(res.ok ? "saved" : "error");
    } catch {
      setSaveState("error");
    }
  }, []);

  const schedulePersist = useCallback(
    (next: CopyEditEntry[], immediate = false) => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (immediate) {
        void persistEdits(next);
      } else {
        saveTimerRef.current = window.setTimeout(() => {
          saveTimerRef.current = null;
          void persistEdits(next);
        }, 280);
      }
    },
    [persistEdits]
  );

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("edit") === "true" || params.get("edit") === "1") {
        setActive(true);
      }
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) setEdits(parsed);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        setActive((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const recordEditForElement = useCallback(
    (el: HTMLElement, immediate = false) => {
      const id = el.dataset.copyEditId;
      const before = el.dataset.copyOrig ?? "";
      if (!id) return;
      const after = normalizeText(el.innerText);
      const changed = after !== before;
      if (changed) el.dataset.copyEdited = "true";
      else delete el.dataset.copyEdited;

      const prev = editsRef.current;
      let next: CopyEditEntry[];
      if (!changed) {
        next = prev.filter((item) => item.id !== id);
      } else {
        const entry: CopyEditEntry = {
          id,
          key: el.dataset.copyKey ?? null,
          tag: el.tagName.toLowerCase(),
          section: findSectionContext(el),
          selector: buildSelector(el),
          before,
          after,
        };
        const idx = prev.findIndex((item) => item.id === id);
        if (idx >= 0) {
          next = [...prev];
          next[idx] = entry;
        } else {
          next = [...prev, entry];
        }
      }
      setEdits(next);
      schedulePersist(next, immediate);
    },
    [schedulePersist]
  );

  useEffect(() => {
    document.documentElement.dataset.copyEditMode = active ? "on" : "off";
    const tagged: HTMLElement[] = [];
    if (active) {
      const nodes = Array.from(document.querySelectorAll<HTMLElement>(EDITABLE_SELECTOR));
      let counter = 0;
      for (const el of nodes) {
        if (!isEditableCandidate(el)) continue;
        if (!el.dataset.copyEditId) {
          counter += 1;
          el.dataset.copyEditId = el.dataset.copyKey || `${buildSelector(el)}::${counter}`;
        }
        if (el.dataset.copyOrig === undefined) {
          el.dataset.copyOrig = normalizeText(el.innerText);
        }
        const id = el.dataset.copyEditId;
        elementMapRef.current.set(id, el);
        el.setAttribute("contenteditable", "true");
        el.setAttribute("spellcheck", "true");
        tagged.push(el);
      }
    } else {
      const nodes = Array.from(document.querySelectorAll<HTMLElement>("[contenteditable='true']"));
      for (const el of nodes) {
        if (el.closest("[data-copy-editor-ui]")) continue;
        el.removeAttribute("contenteditable");
        el.removeAttribute("spellcheck");
      }
    }
    if (!active) return;

    const onCaptureClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest("[data-copy-editor-ui]")) return;
      const editable = target.closest<HTMLElement>("[contenteditable='true']");
      if (editable) {
        e.preventDefault();
        e.stopPropagation();
        if (document.activeElement !== editable) editable.focus();
      }
    };
    const onInput = (e: Event) => {
      const el = e.target as HTMLElement | null;
      if (!el || el.getAttribute("contenteditable") !== "true" || el.closest("[data-copy-editor-ui]")) return;
      recordEditForElement(el, false);
    };
    const onBlur = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || el.getAttribute("contenteditable") !== "true" || el.closest("[data-copy-editor-ui]")) return;
      recordEditForElement(el, true);
    };
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || el.getAttribute("contenteditable") !== "true" || el.closest("[data-copy-editor-ui]")) return;
      e.preventDefault();
      document.execCommand("insertText", false, e.clipboardData?.getData("text/plain") ?? "");
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || el.getAttribute("contenteditable") !== "true" || el.closest("[data-copy-editor-ui]")) return;
      if (e.key === "Escape" || (e.key === "Enter" && SINGLE_LINE_TAGS.has(el.tagName))) {
        e.preventDefault();
        el.blur();
      }
    };

    document.addEventListener("click", onCaptureClick, true);
    document.addEventListener("input", onInput, true);
    document.addEventListener("blur", onBlur, true);
    document.addEventListener("paste", onPaste, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("click", onCaptureClick, true);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("blur", onBlur, true);
      document.removeEventListener("paste", onPaste, true);
      document.removeEventListener("keydown", onKeyDown, true);
      for (const el of tagged) {
        el.removeAttribute("contenteditable");
        el.removeAttribute("spellcheck");
      }
    };
  }, [active, recordEditForElement]);

  const handleUndoOne = (entry: CopyEditEntry) => {
    const el = elementMapRef.current.get(entry.id);
    if (el) {
      el.innerText = entry.before;
      delete el.dataset.copyEdited;
    }
    const next = edits.filter((e) => e.id !== entry.id);
    setEdits(next);
    schedulePersist(next, true);
  };

  const handleResetAll = async () => {
    for (const entry of edits) {
      const el = elementMapRef.current.get(entry.id);
      if (el) {
        el.innerText = entry.before;
        delete el.dataset.copyEdited;
      }
    }
    setEdits([]);
    setShowDiff(false);
    setSaveState("idle");
    try {
      localStorage.removeItem(STORAGE_KEY);
      await fetch(ENDPOINT, { method: "DELETE" });
    } catch {
      // ignore
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify({ updatedAt: new Date().toISOString(), edits }, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div data-copy-editor-ui="true">
      <style>{`
        html[data-copy-edit-mode="on"] [contenteditable="true"]:hover {
          outline: 1.5px dashed rgba(62, 174, 230, 0.78);
          outline-offset: 2px;
          background-color: rgba(62, 174, 230, 0.1);
        }
        html[data-copy-edit-mode="on"] [contenteditable="true"]:focus {
          outline: 2px solid #3eaee6 !important;
          outline-offset: 2px;
          background-color: rgba(62, 174, 230, 0.16);
        }
        [data-copy-edited="true"] {
          text-decoration: underline wavy rgba(47, 179, 128, 0.78);
          text-underline-offset: 3px;
        }
      `}</style>
      <div
        style={{
          position: "fixed",
          left: 12,
          bottom: 12,
          zIndex: 99999,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 8,
        }}
      >
        {showDiff && (
          <div
            style={{
              width: 380,
              maxHeight: "48vh",
              overflow: "auto",
              borderRadius: 10,
              background: "rgba(18, 22, 30, 0.96)",
              color: "#eef2f7",
              border: "1px solid rgba(255,255,255,0.14)",
              padding: 10,
              display: "flex",
              flexDirection: "column",
              gap: 6,
              fontSize: 12,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong>App Copy Edits ({edits.length})</strong>
              <button className="btn btn-sm" onClick={() => setShowDiff(false)}>
                <X size={11} />
              </button>
            </div>
            {edits.length === 0 ? (
              <span style={{ color: "#93a7be" }}>
                Click any text in the app to edit. Auto-saves to <code>.copy-edits-app.json</code>.
              </span>
            ) : (
              edits.map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    padding: 7,
                    borderRadius: 6,
                    background: "rgba(255,255,255,0.05)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 3,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "#93a7be" }}>
                    <span>&lt;{entry.tag}&gt; · {entry.section}</span>
                    <button className="btn btn-sm" style={{ height: 20 }} onClick={() => handleUndoOne(entry)}>
                      <Undo2 size={10} /> Undo
                    </button>
                  </div>
                  <div style={{ color: "#fca5a5", textDecoration: "line-through" }}>{entry.before}</div>
                  <div style={{ color: "#86efac" }}>{entry.after}</div>
                </div>
              ))
            )}
          </div>
        )}

        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "5px 8px",
            borderRadius: 999,
            background: "rgba(18, 22, 30, 0.94)",
            border: "1px solid rgba(62, 174, 230, 0.45)",
            color: "#eef2f7",
            boxShadow: "0 10px 26px rgba(0,0,0,0.4)",
            fontSize: 11.5,
          }}
        >
          <button
            type="button"
            className={`btn btn-sm ${active ? "btn-primary" : ""}`}
            style={{ borderRadius: 999 }}
            onClick={() => setActive((v) => !v)}
            title="Toggle Copy Edit Mode (Cmd/Ctrl+Shift+E)"
          >
            {active ? <Check size={12} /> : <Pencil size={12} />}
            {active ? "Done Editing" : "Edit Copy"}
          </button>
          {(active || edits.length > 0) && (
            <>
              <span style={{ color: saveState === "saved" ? "#7ee3b8" : "#9bb2ca", padding: "0 4px" }}>
                {edits.length === 0 ? "Click text" : saveState === "saved" ? `${edits.length} saved` : `${edits.length} edits`}
              </span>
              <button type="button" className="btn btn-sm" style={{ borderRadius: 999 }} onClick={() => setShowDiff((v) => !v)}>
                <Eye size={11} /> Diff ({edits.length})
              </button>
              {edits.length > 0 && (
                <>
                  <button type="button" className="btn btn-sm" style={{ borderRadius: 999 }} onClick={handleCopyJson}>
                    {copied ? <Check size={11} /> : <Copy size={11} />}
                    {copied ? "Copied" : "JSON"}
                  </button>
                  <button type="button" className="btn btn-sm" style={{ borderRadius: 999 }} onClick={handleResetAll}>
                    <RotateCcw size={11} />
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
