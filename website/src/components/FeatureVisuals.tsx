"use client";

import React, { useState } from "react";
import { Check, Crosshair, Layers, RefreshCw, SlidersHorizontal, Sun } from "lucide-react";
import { usePlatform } from "./PlatformProvider";
import { PLATFORM_COPY } from "@/content/copy";
import type { FeatureChapter } from "@/content/copy";

function LiveStageVisual() {
  const [angle, setAngle] = useState(145);

  return (
    <div className="feature-visual-surface">
      <div className="fv-stage-card">
        <div
          className="fv-light-beam"
          style={{
            transform: `rotate(${angle}deg)`,
          }}
          aria-hidden="true"
        />
        <div className="fv-focus-target">
          <div className="fv-focus-ring" aria-hidden="true">
            <Crosshair size={18} />
          </div>
          <span className="fv-focus-caption">Focused on Canopy Tile · f/2.8</span>
        </div>
      </div>

      <div className="fv-control-strip">
        <label className="fv-slider-label">
          <span className="fv-slider-head">
            <Sun size={13} aria-hidden="true" />
            <span>Light rotation</span>
            <strong className="tabular">{angle}°</strong>
          </span>
          <input
            type="range"
            min={0}
            max={360}
            value={angle}
            onChange={(e) => setAngle(Number(e.target.value))}
            aria-label="Rotate studio light preview"
          />
        </label>
      </div>
    </div>
  );
}

function BrickRealismVisual() {
  const [mode, setMode] = useState<"realistic" | "clean">("realistic");

  return (
    <div className="feature-visual-surface">
      <div className="fv-realism-grid">
        <div className={`fv-brick-swatch ${mode === "realistic" ? "is-realistic" : ""}`}>
          <div className="fv-studs" aria-hidden="true">
            <span className="fv-stud" />
            <span className="fv-stud" />
            <span className="fv-stud" />
            <span className="fv-stud" />
          </div>
          <div className="fv-swatch-meta">
            <strong>{mode === "realistic" ? "Tabletop Realism" : "Flat Digital"}</strong>
            <span>
              {mode === "realistic"
                ? "Molded stud logos, soft seams, faint micro-wear"
                : "Sharp edges, uniform gloss, zero variation"}
            </span>
          </div>
        </div>
      </div>

      <div className="fv-toggle-row" role="group" aria-label="Compare brick finish">
        <button
          type="button"
          className={`fv-chip-btn ${mode === "clean" ? "is-active" : ""}`}
          onClick={() => setMode("clean")}
        >
          Standard CGI
        </button>
        <button
          type="button"
          className={`fv-chip-btn ${mode === "realistic" ? "is-active" : ""}`}
          onClick={() => setMode("realistic")}
        >
          Studio Booth Realism
        </button>
      </div>
    </div>
  );
}

function StudioCompanionVisual() {
  const { activeDesktop } = usePlatform();
  const [reloaded, setReloaded] = useState(false);
  const shortcut = PLATFORM_COPY[activeDesktop].openShortcut;

  return (
    <div className="feature-visual-surface">
      <div className="fv-companion-stack">
        <div className="fv-file-row">
          <span className="fv-file-pill">.io</span>
          <div className="fv-file-text">
            <strong>Medieval_Blacksmith.io</strong>
            <span>1,842 pieces · 4 saved cameras · 14 printed tiles</span>
          </div>
          <span className="fv-kbd">{shortcut}</span>
        </div>

        <div className={`fv-reload-banner ${reloaded ? "is-done" : ""}`}>
          <div className="fv-reload-copy">
            <strong>{reloaded ? "Model updated — Stage kept intact" : "Saved in BrickLink Studio"}</strong>
            <span>
              {reloaded
                ? "Camera angle, lights, and backdrop stayed right where you left them."
                : "Updated geometry detected on disk."}
            </span>
          </div>
          <button
            type="button"
            className="fv-reload-btn"
            onClick={() => setReloaded((prev) => !prev)}
          >
            {reloaded ? <Check size={13} aria-hidden="true" /> : <RefreshCw size={13} aria-hidden="true" />}
            <span>{reloaded ? "Reloaded" : "Reload Model"}</span>
          </button>
        </div>

        <div className="fv-packs-row">
          <span className="fv-pack-tag">BrickLink Studio Parts</span>
          <span className="fv-pack-tag">Custom Decals</span>
          <span className="fv-pack-tag">+ Fabuland Pack (.zip)</span>
        </div>
      </div>
    </div>
  );
}

function BatchExportVisual() {
  const [wipe, setWipe] = useState(52);

  return (
    <div className="feature-visual-surface">
      <div className="fv-wipe-box">
        <div className="fv-wipe-layer fv-wipe-right">
          <span className="fv-wipe-badge fv-wipe-badge-right">Warm Dawn</span>
        </div>
        <div
          className="fv-wipe-layer fv-wipe-left"
          style={{ clipPath: `inset(0 ${100 - wipe}% 0 0)` }}
        >
          <span className="fv-wipe-badge fv-wipe-badge-left">Studio Softbox</span>
        </div>
        <div className="fv-wipe-line" style={{ left: `${wipe}%` }} aria-hidden="true">
          <span className="fv-wipe-handle">
            <SlidersHorizontal size={12} />
          </span>
        </div>
        <input
          type="range"
          min={12}
          max={88}
          value={wipe}
          onChange={(e) => setWipe(Number(e.target.value))}
          className="fv-wipe-range"
          aria-label="Drag split-screen comparison slider"
        />
      </div>

      <div className="fv-queue-list">
        <div className="fv-queue-item">
          <span className="fv-queue-dot is-done" aria-hidden="true" />
          <span className="fv-queue-name">Hero 3/4 · 4K PNG</span>
          <span className="fv-queue-status">Done</span>
        </div>
        <div className="fv-queue-item">
          <span className="fv-queue-dot is-active" aria-hidden="true" />
          <span className="fv-queue-name">Transparent Cutout + Shadow Layer</span>
          <span className="fv-queue-status">Rendering</span>
        </div>
        <div className="fv-queue-item">
          <span className="fv-queue-dot" aria-hidden="true" />
          <span className="fv-queue-name">
            <Layers size={11} aria-hidden="true" /> Back View · 4K Layered
          </span>
          <span className="fv-queue-status">Queued</span>
        </div>
      </div>
    </div>
  );
}

export function FeatureVisual({ kind }: { kind: FeatureChapter["visualKind"] }) {
  switch (kind) {
    case "live-stage":
      return <LiveStageVisual />;
    case "brick-realism":
      return <BrickRealismVisual />;
    case "studio-companion":
      return <StudioCompanionVisual />;
    case "batch-export":
      return <BatchExportVisual />;
  }
}
