"use client";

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

const STORAGE_KEY = "sb_copy_edits_web_v1";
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
  // Skip wrapper elements whose text comes mostly from child editable blocks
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
    const cls = Array.from(cur.classList)
      .filter((c) => !c.startsWith("sb-ce-"))
      .slice(0, 2);
    if (cls.length) {
      part += `.${cls.join(".")}`;
    }
    const parent = cur.parentElement;
    if (parent) {
      const sameTag = Array.from(parent.children).filter((c) => c.tagName === cur!.tagName);
      if (sameTag.length > 1) {
        part += `:nth-of-type(${sameTag.indexOf(cur) + 1})`;
      }
    }
    parts.unshift(part);
    cur = cur.parentElement;
  }
  return parts.join(" > ");
}

function findSectionContext(el: HTMLElement): string {
  const sec = el.closest("section, header, footer, article, main");
  if (!sec) return "page";
  if (sec.id) return `#${sec.id}`;
  const heading = sec.querySelector("h1, h2, h3");
  if (heading?.textContent) {
    return normalizeText(heading.textContent).slice(0, 48);
  }
  return sec.tagName.toLowerCase();
}

export function DevCopyEditor() {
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
      // ignore storage quota errors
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

  // Restore saved edits from localStorage & support `?edit=true` on load
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("edit") === "true" || params.get("edit") === "1") {
        setActive(true);
      }
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setEdits(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Keyboard shortcut: Cmd+Shift+E / Ctrl+Shift+E toggles Edit Mode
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

  // Re-apply stored edits onto DOM when Edit Mode activates or on initial restore
  const recordEditForElement = useCallback(
    (el: HTMLElement, immediate = false) => {
      const id = el.dataset.copyEditId;
      const before = el.dataset.copyOrig ?? "";
      if (!id) return;
      const after = normalizeText(el.innerText);
      const changed = after !== before;
      if (changed) {
        el.dataset.copyEdited = "true";
      } else {
        delete el.dataset.copyEdited;
      }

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

  // Attach/detach contenteditable + capture-phase event guards when active toggles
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
          const sel = buildSelector(el);
          el.dataset.copyEditId = el.dataset.copyKey || `${sel}::${counter}`;
        }
        if (el.dataset.copyOrig === undefined) {
          el.dataset.copyOrig = normalizeText(el.innerText);
        }
        const id = el.dataset.copyEditId;
        elementMapRef.current.set(id, el);

        // Re-apply any existing saved edit matching this selector/before text
        const saved = editsRef.current.find(
          (e) => e.id === id || (e.selector === buildSelector(el) && e.before === el.dataset.copyOrig)
        );
        if (saved && normalizeText(el.innerText) !== saved.after) {
          el.innerText = saved.after;
          el.dataset.copyEdited = "true";
          el.dataset.copyEditId = saved.id;
          elementMapRef.current.set(saved.id, el);
        }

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
        // Stop links/buttons/cards/FAQ summaries from triggering navigation while editing text
        e.preventDefault();
        e.stopPropagation();
        if (document.activeElement !== editable) {
          editable.focus();
        }
      }
    };

    const onInput = (e: Event) => {
      const el = e.target as HTMLElement | null;
      if (!el || el.getAttribute("contenteditable") !== "true" || el.closest("[data-copy-editor-ui]")) {
        return;
      }
      recordEditForElement(el, false);
    };

    const onBlur = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || el.getAttribute("contenteditable") !== "true" || el.closest("[data-copy-editor-ui]")) {
        return;
      }
      recordEditForElement(el, true);
    };

    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || el.getAttribute("contenteditable") !== "true" || el.closest("[data-copy-editor-ui]")) {
        return;
      }
      e.preventDefault();
      const plain = e.clipboardData?.getData("text/plain") ?? "";
      document.execCommand("insertText", false, plain);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || el.getAttribute("contenteditable") !== "true" || el.closest("[data-copy-editor-ui]")) {
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        el.blur();
      } else if (e.key === "Enter" && SINGLE_LINE_TAGS.has(el.tagName)) {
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
    const json = JSON.stringify(
      {
        updatedAt: new Date().toISOString(),
        pageUrl: window.location.pathname,
        edits,
      },
      null,
      2
    );
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div data-copy-editor-ui="true">
      {/* Scoped styles for dev-only copy editing highlights & floating HUD */}
      <style>{`
        html[data-copy-edit-mode="on"] [contenteditable="true"] {
          cursor: text !important;
          border-radius: 4px;
          transition: outline-color 120ms ease, background-color 120ms ease;
        }
        html[data-copy-edit-mode="on"] [contenteditable="true"]:hover {
          outline: 1.5px dashed rgba(62, 174, 230, 0.78);
          outline-offset: 2px;
          background-color: rgba(62, 174, 230, 0.08);
        }
        html[data-copy-edit-mode="on"] [contenteditable="true"]:focus {
          outline: 2px solid #3eaee6 !important;
          outline-offset: 3px;
          background-color: rgba(62, 174, 230, 0.14);
        }
        [data-copy-edited="true"] {
          text-decoration: underline wavy rgba(47, 179, 128, 0.75);
          text-underline-offset: 4px;
        }
        .sb-ce-dock {
          position: fixed;
          right: 16px;
          bottom: 16px;
          z-index: 99999;
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 10px;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        }
        .sb-ce-bar {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 8px;
          border-radius: 999px;
          background: rgba(18, 22, 30, 0.94);
          color: #eef2f7;
          border: 1px solid rgba(62, 174, 230, 0.45);
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42);
          backdrop-filter: blur(12px);
          font-size: 12px;
        }
        .sb-ce-btn {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          height: 28px;
          padding: 0 11px;
          border-radius: 999px;
          border: 1px solid rgba(255, 255, 255, 0.14);
          background: rgba(255, 255, 255, 0.07);
          color: #eef2f7;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
        }
        .sb-ce-btn:hover {
          background: rgba(255, 255, 255, 0.14);
        }
        .sb-ce-btn-primary {
          background: #3eaee6;
          border-color: #3eaee6;
          color: #0b1118;
        }
        .sb-ce-btn-primary:hover {
          background: #58bdf0;
        }
        .sb-ce-status {
          font-size: 11px;
          color: #9bb2ca;
          padding: 0 6px;
          white-space: nowrap;
        }
        .sb-ce-status.is-saved {
          color: #7ee3b8;
        }
        .sb-ce-panel {
          width: min(440px, calc(100vw - 32px));
          max-height: 55vh;
          overflow: auto;
          border-radius: 12px;
          background: rgba(18, 22, 30, 0.97);
          color: #eef2f7;
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: 0 18px 42px rgba(0, 0, 0, 0.5);
          padding: 12px;
          display: flex;
          flex-direction: column;
          gap: 8px;
          font-size: 12px;
        }
        .sb-ce-panel-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding-bottom: 8px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        }
        .sb-ce-item {
          padding: 8px 10px;
          border-radius: 8px;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.08);
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .sb-ce-item-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 10.5px;
          color: #93a7be;
        }
        .sb-ce-before {
          color: #fca5a5;
          text-decoration: line-through;
          line-height: 1.4;
        }
        .sb-ce-after {
          color: #86efac;
          line-height: 1.4;
        }
      `}</style>

      <div className="sb-ce-dock">
        {showDiff && (
          <div className="sb-ce-panel" role="dialog" aria-label="Recorded copy edits">
            <div className="sb-ce-panel-head">
              <strong>
                Recorded Copy Edits ({edits.length})
              </strong>
              <button
                type="button"
                className="sb-ce-btn"
                style={{ height: 24, padding: "0 8px" }}
                onClick={() => setShowDiff(false)}
              >
                <X size={12} />
              </button>
            </div>
            {edits.length === 0 ? (
              <span style={{ color: "#93a7be" }}>
                Click any text on the page to edit it. Changes auto-save to{" "}
                <code>website/.copy-edits.json</code>—just tell me &ldquo;I&apos;m done&rdquo; when
                ready.
              </span>
            ) : (
              edits.map((entry) => (
                <div key={entry.id} className="sb-ce-item">
                  <div className="sb-ce-item-top">
                    <span>
                      &lt;{entry.tag}&gt; · {entry.section}
                    </span>
                    <button
                      type="button"
                      className="sb-ce-btn"
                      style={{ height: 22, padding: "0 7px", fontSize: 11 }}
                      onClick={() => handleUndoOne(entry)}
                    >
                      <Undo2 size={11} />
                      Undo
                    </button>
                  </div>
                  <div className="sb-ce-before">{entry.before}</div>
                  <div className="sb-ce-after">{entry.after}</div>
                </div>
              ))
            )}
          </div>
        )}

        <div className="sb-ce-bar">
          <button
            type="button"
            className={`sb-ce-btn ${active ? "sb-ce-btn-primary" : ""}`}
            onClick={() => setActive((v) => !v)}
            title="Toggle browser copy edit mode (Cmd/Ctrl+Shift+E)"
          >
            {active ? <Check size={13} /> : <Pencil size={13} />}
            <span>{active ? "Done Editing" : "Edit Copy"}</span>
          </button>

          {(active || edits.length > 0) && (
            <>
              <span className={`sb-ce-status ${saveState === "saved" ? "is-saved" : ""}`}>
                {edits.length === 0
                  ? "Click any text"
                  : saveState === "saving"
                  ? "Saving..."
                  : saveState === "saved"
                  ? `${edits.length} saved to file`
                  : `${edits.length} edit${edits.length === 1 ? "" : "s"}`}
              </span>

              <button
                type="button"
                className="sb-ce-btn"
                onClick={() => setShowDiff((v) => !v)}
              >
                <Eye size={12} />
                <span>Diff ({edits.length})</span>
              </button>

              {edits.length > 0 && (
                <>
                  <button type="button" className="sb-ce-btn" onClick={handleCopyJson}>
                    {copied ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copied ? "Copied" : "Copy JSON"}</span>
                  </button>
                  <button
                    type="button"
                    className="sb-ce-btn"
                    onClick={handleResetAll}
                    title="Revert all copy edits"
                  >
                    <RotateCcw size={12} />
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
