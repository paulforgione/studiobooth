"use client";

import React, { useEffect, useRef } from "react";
import { Apple, Check, ExternalLink, X } from "lucide-react";
import { SUPPORT_COPY } from "@/content/copy";

export interface DownloadedBuildInfo {
  osName: string;
  label: string;
  filename?: string;
  version: string | null;
}

interface SupportPopupProps {
  build: DownloadedBuildInfo | null;
  onClose: () => void;
}

export function SupportPopup({ build, onClose }: SupportPopupProps) {
  const ctaRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    if (!build) return;
    const prevActive = document.activeElement as HTMLElement | null;
    ctaRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      prevActive?.focus?.();
    };
  }, [build, onClose]);

  if (!build) return null;

  const buildSummary = [
    build.filename ?? `${build.osName} (${build.label})`,
    build.version && !build.filename?.includes(build.version) ? build.version : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className="support-popup-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="support-popup-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="support-popup-title"
        aria-describedby="support-popup-desc"
      >
        <button
          type="button"
          className="support-popup-close"
          onClick={onClose}
          aria-label="Close dialog"
        >
          <X size={16} aria-hidden="true" />
        </button>

        <div className="support-popup-badge">
          <Check size={13} aria-hidden="true" />
          <span>{SUPPORT_COPY.popupBadge}</span>
        </div>

        <h2 id="support-popup-title" className="support-popup-heading">
          {SUPPORT_COPY.popupHeading}
        </h2>

        <p className="support-popup-build">{buildSummary}</p>

        <p id="support-popup-desc" className="support-popup-body">
          {SUPPORT_COPY.popupBody}
        </p>

        <div className="support-popup-actions">
          <a
            ref={ctaRef}
            href={SUPPORT_COPY.kofiUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary btn-lg support-popup-cta"
            onClick={onClose}
          >
            <Apple size={16} className="cider-apple-icon" aria-hidden="true" />
            <span>{SUPPORT_COPY.buttonLabel}</span>
            <ExternalLink size={14} aria-hidden="true" />
          </a>

          <button type="button" className="support-popup-dismiss" onClick={onClose}>
            {SUPPORT_COPY.popupDismiss}
          </button>
        </div>
      </div>
    </div>
  );
}
