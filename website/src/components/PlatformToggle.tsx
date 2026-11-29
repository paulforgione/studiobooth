"use client";

import React from "react";
import { Check, Copy, Laptop, Monitor, Terminal } from "lucide-react";
import { usePlatform } from "./PlatformProvider";
import type { DesktopPlatform, VisitorOs } from "@/lib/platform";
import { HERO_COPY } from "@/content/copy";

export function AndroidWindowsLinuxToggle({ className = "" }: { className?: string }) {
  const { activeDesktop, setActiveDesktop } = usePlatform();

  return (
    <div
      className={`android-os-toggle ${className}`.trim()}
      role="region"
      aria-label="Choose desktop operating system"
    >
      <span className="android-toggle-label">{HERO_COPY.androidPrompt}</span>
      <div className="android-toggle-group" role="tablist" aria-label="Windows or Linux">
        <button
          type="button"
          role="tab"
          aria-selected={activeDesktop === "windows"}
          className={`android-toggle-btn ${activeDesktop === "windows" ? "is-active" : ""}`}
          onClick={() => setActiveDesktop("windows")}
        >
          <Monitor size={15} aria-hidden="true" />
          <span>Windows</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeDesktop === "linux"}
          className={`android-toggle-btn ${activeDesktop === "linux" ? "is-active" : ""}`}
          onClick={() => setActiveDesktop("linux")}
        >
          <Terminal size={15} aria-hidden="true" />
          <span>Linux</span>
        </button>
      </div>
      {activeDesktop !== "mac" && (
        <button
          type="button"
          className="android-mac-link"
          onClick={() => setActiveDesktop("mac")}
        >
          Using a Mac instead?
        </button>
      )}
      {activeDesktop === "mac" && (
        <span className="android-mac-note">Showing Mac UI — tap Windows or Linux above to switch back.</span>
      )}
    </div>
  );
}

export function DesktopPlatformTabs() {
  const { activeDesktop, setActiveDesktop, showAndroidToggle } = usePlatform();

  if (showAndroidToggle) {
    return null;
  }

  const options: { id: DesktopPlatform; label: string; icon: React.ReactNode }[] = [
    { id: "mac", label: "macOS", icon: <Laptop size={13} aria-hidden="true" /> },
    { id: "windows", label: "Windows", icon: <Monitor size={13} aria-hidden="true" /> },
    { id: "linux", label: "Linux", icon: <Terminal size={13} aria-hidden="true" /> },
  ];

  return (
    <div className="platform-tabs" role="tablist" aria-label="Preview Studio Booth by operating system">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          role="tab"
          aria-selected={activeDesktop === opt.id}
          className={`platform-tab ${activeDesktop === opt.id ? "is-active" : ""}`}
          onClick={() => setActiveDesktop(opt.id)}
        >
          {opt.icon}
          <span>{opt.label}</span>
        </button>
      ))}
    </div>
  );
}

export function CopyDesktopLinkButton({ targetLabel }: { targetLabel: string }) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText("https://studiobooth.app/#download");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button type="button" className="btn btn-secondary" onClick={handleCopy}>
      {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      <span>{copied ? HERO_COPY.copiedLinkLabel : `Copy link for your ${targetLabel}`}</span>
    </button>
  );
}

export function VisitorPreviewSwitcher() {
  const { visitorOs, simulateVisitorOs } = usePlatform();

  const modes: { id: VisitorOs; label: string }[] = [
    { id: "mac", label: "macOS" },
    { id: "ios", label: "iOS" },
    { id: "windows", label: "Windows" },
    { id: "linux", label: "Linux" },
    { id: "android", label: "Android" },
  ];

  return (
    <div className="visitor-switcher" aria-label="Preview site as another operating system">
      <span className="visitor-switcher-label">Preview OS detection:</span>
      <div className="visitor-switcher-buttons">
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`visitor-pill ${visitorOs === m.id ? "is-active" : ""}`}
            onClick={() => simulateVisitorOs(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );
}
