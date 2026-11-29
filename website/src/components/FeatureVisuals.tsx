"use client";

import React, { useState } from "react";
import { Check, Layers, RefreshCw, SlidersHorizontal, Sun } from "lucide-react";
import { usePlatform } from "./PlatformProvider";
import { PLATFORM_COPY } from "@/content/copy";
import type { FeatureChapter } from "@/content/copy";

type FocusPlane = "front" | "mid" | "back";

function LiveStageVisual() {
  const [angle, setAngle] = useState(135);
  const [focusPlane, setFocusPlane] = useState<FocusPlane>("mid");

  const rad = (angle * Math.PI) / 180;
  // Light source position on an orbital ring around the stage
  const lightX = 210 + Math.cos(rad) * 150;
  const lightY = 92 + Math.sin(rad) * 52;
  // Directional ground shadow cast opposite the light source
  const shadowDx = -Math.cos(rad) * 20;
  const shadowDy = -Math.sin(rad) * 7;

  const focusMeta: Record<FocusPlane, { label: string; cx: number; cy: number }> = {
    front: { label: "Foreground Brick · f/2.0", cx: 118, cy: 146 },
    mid: { label: "Canopy Brick · f/2.8", cx: 214, cy: 112 },
    back: { label: "Rear Tower · f/2.8", cx: 304, cy: 84 },
  };

  const blurFor = (plane: FocusPlane): string => {
    if (plane === focusPlane) return "none";
    if (focusPlane === "mid") return "blur(1.9px)";
    if (plane === "mid") return "blur(1.7px)";
    return "blur(3.2px)";
  };

  const active = focusMeta[focusPlane];

  return (
    <div className="feature-visual-surface">
      <div className="fv-stage-card">
        <div className="fv-stage-top-hint">
          <span>Click any brick to rack focus</span>
          <span className="fv-stage-pill tabular">{active.label}</span>
        </div>

        <svg
          viewBox="0 0 420 205"
          className="fv-live-svg"
          role="img"
          aria-label="Interactive live lighting rotation and click-to-focus depth of field demo"
        >
          <defs>
            <radialGradient
              id="fvKeyLight"
              cx={`${Math.round((lightX / 420) * 100)}%`}
              cy={`${Math.round((lightY / 205) * 100)}%`}
              r="72%"
            >
              <stop offset="0%" stopColor="rgba(125, 206, 255, 0.36)" />
              <stop offset="48%" stopColor="rgba(255, 226, 170, 0.12)" />
              <stop offset="100%" stopColor="rgba(0, 0, 0, 0)" />
            </radialGradient>
            <linearGradient id="fvFloorGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#262c38" />
              <stop offset="100%" stopColor="#191d25" />
            </linearGradient>
          </defs>

          {/* Tabletop cyclorama backdrop + orbiting light wash */}
          <rect x="0" y="0" width="420" height="205" fill="url(#fvFloorGrad)" />
          <ellipse cx="210" cy="186" rx="220" ry="62" fill="rgba(255,255,255,0.035)" />
          <rect x="0" y="0" width="420" height="205" fill="url(#fvKeyLight)" />

          {/* Light source indicator orbiting the stage */}
          <g className="fv-orbit-sun" aria-hidden="true">
            <line
              x1={lightX}
              y1={lightY}
              x2="210"
              y2="122"
              stroke="rgba(125, 211, 252, 0.24)"
              strokeDasharray="3 4"
              strokeWidth="1.2"
            />
            <circle cx={lightX} cy={lightY} r="11" fill="rgba(62, 174, 230, 0.22)" />
            <circle cx={lightX} cy={lightY} r="5.5" fill="#ffd977" stroke="#ffffff" strokeWidth="1.2" />
          </g>

          {/* BACK PLANE: Blue Tower Brick */}
          <g
            className="fv-clickable-brick"
            onClick={() => setFocusPlane("back")}
            style={{ filter: blurFor("back"), transition: "filter 220ms ease" }}
          >
            <ellipse
              cx={304 + shadowDx * 0.75}
              cy={124 + shadowDy * 0.75}
              rx="34"
              ry="11"
              fill="rgba(5, 9, 16, 0.45)"
            />
            <polygon points="274,78 304,63 334,78 304,93" fill="#46aef0" stroke="rgba(255,255,255,0.3)" strokeWidth="0.8" />
            <polygon points="274,78 304,93 304,122 274,107" fill="#2376b0" />
            <polygon points="304,93 334,78 334,107 304,122" fill="#185582" />
            <ellipse cx="294" cy="76" rx="6.5" ry="3.4" fill="#5ec0fa" stroke="rgba(255,255,255,0.35)" strokeWidth="0.7" />
            <ellipse cx="314" cy="76" rx="6.5" ry="3.4" fill="#5ec0fa" stroke="rgba(255,255,255,0.35)" strokeWidth="0.7" />
          </g>

          {/* MID PLANE: Yellow Hero Canopy Brick */}
          <g
            className="fv-clickable-brick"
            onClick={() => setFocusPlane("mid")}
            style={{ filter: blurFor("mid"), transition: "filter 220ms ease" }}
          >
            <ellipse
              cx={214 + shadowDx}
              cy={152 + shadowDy}
              rx="46"
              ry="14"
              fill="rgba(5, 9, 16, 0.52)"
            />
            <polygon points="172,102 214,82 256,102 214,122" fill="#ffd24c" stroke="rgba(255,255,255,0.45)" strokeWidth="0.9" />
            <polygon points="172,102 214,122 214,152 172,132" fill="#dfa21b" />
            <polygon points="214,122 256,102 256,132 214,152" fill="#b37a0c" />
            {/* Glass canopy sheen */}
            <polygon
              points="182,110 208,123 208,139 182,126"
              fill="rgba(255,255,255,0.3)"
              stroke="rgba(255,255,255,0.5)"
              strokeWidth="0.7"
            />
            {[
              [200, 99],
              [214, 92],
              [228, 99],
              [214, 106],
            ].map(([sx, sy], i) => (
              <ellipse
                key={i}
                cx={sx}
                cy={sy}
                rx="6.8"
                ry="3.6"
                fill="#ffdf75"
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="0.7"
              />
            ))}
          </g>

          {/* FRONT PLANE: Red Foreground Brick */}
          <g
            className="fv-clickable-brick"
            onClick={() => setFocusPlane("front")}
            style={{ filter: blurFor("front"), transition: "filter 220ms ease" }}
          >
            <ellipse
              cx={118 + shadowDx * 1.15}
              cy={178 + shadowDy * 1.1}
              rx="42"
              ry="13"
              fill="rgba(5, 9, 16, 0.56)"
            />
            <polygon points="82,136 118,118 154,136 118,154" fill="#ee4b4b" stroke="rgba(255,255,255,0.35)" strokeWidth="0.9" />
            <polygon points="82,136 118,154 118,180 82,162" fill="#c42b2b" />
            <polygon points="118,154 154,136 154,162 118,180" fill="#921c1c" />
            <ellipse cx="108" cy="134" rx="7.2" ry="3.8" fill="#f76363" stroke="rgba(255,255,255,0.38)" strokeWidth="0.7" />
            <ellipse cx="128" cy="134" rx="7.2" ry="3.8" fill="#f76363" stroke="rgba(255,255,255,0.38)" strokeWidth="0.7" />
          </g>

          {/* Animated DOF Focus Reticle */}
          <g
            style={{
              transform: `translate(${active.cx}px, ${active.cy}px)`,
              transition: "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)",
              pointerEvents: "none",
            }}
          >
            <circle cx="0" cy="0" r="20" fill="rgba(62, 174, 230, 0.1)" stroke="#3eaee6" strokeWidth="1.8" />
            <circle cx="0" cy="0" r="26" fill="none" stroke="rgba(62, 174, 230, 0.28)" strokeWidth="3" />
            <line x1="-26" y1="0" x2="-17" y2="0" stroke="#7dd3fc" strokeWidth="1.5" />
            <line x1="17" y1="0" x2="26" y2="0" stroke="#7dd3fc" strokeWidth="1.5" />
            <line x1="0" y1="-26" x2="0" y2="-17" stroke="#7dd3fc" strokeWidth="1.5" />
            <line x1="0" y1="17" x2="0" y2="26" stroke="#7dd3fc" strokeWidth="1.5" />
          </g>
        </svg>
      </div>

      <div className="fv-control-strip">
        <label className="fv-slider-label">
          <span className="fv-slider-head">
            <Sun size={13} aria-hidden="true" />
            <span>Rotate key light</span>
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
  const isReal = mode === "realistic";

  return (
    <div className="feature-visual-surface">
      <div className="fv-realism-grid">
        <div className={`fv-brick-swatch ${isReal ? "is-realistic" : ""}`}>
          {/* Subtle organic surface smudges & micro-scratches SVG overlay (NO diagonal banding!) */}
          {isReal && (
            <svg
              className="fv-wear-overlay"
              viewBox="0 0 400 200"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <radialGradient id="smudgeA" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(255,255,255,0.12)" />
                  <stop offset="55%" stopColor="rgba(255,255,255,0.04)" />
                  <stop offset="100%" stopColor="rgba(255,255,255,0)" />
                </radialGradient>
                <radialGradient id="smudgeB" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(6,28,54,0.16)" />
                  <stop offset="65%" stopColor="rgba(6,28,54,0.05)" />
                  <stop offset="100%" stopColor="rgba(6,28,54,0)" />
                </radialGradient>
              </defs>

              {/* Soft handling fingerprint smudges */}
              <ellipse cx="295" cy="118" rx="48" ry="30" transform="rotate(-18 295 118)" fill="url(#smudgeA)" />
              <ellipse cx="145" cy="128" rx="42" ry="22" transform="rotate(14 145 128)" fill="url(#smudgeB)" />
              <ellipse cx="330" cy="48" rx="34" ry="20" transform="rotate(24 330 48)" fill="url(#smudgeA)" />

              {/* Subtle curved hairline ABS micro-scratches catching light */}
              <path
                d="M 248 92 Q 266 86 286 95"
                fill="none"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="0.7"
                strokeLinecap="round"
              />
              <path
                d="M 272 134 Q 294 128 318 119"
                fill="none"
                stroke="rgba(255,255,255,0.18)"
                strokeWidth="0.6"
                strokeLinecap="round"
              />
              <path
                d="M 96 106 Q 112 114 134 110"
                fill="none"
                stroke="rgba(255,255,255,0.17)"
                strokeWidth="0.55"
                strokeLinecap="round"
              />
              <path
                d="M 192 98 Q 204 108 214 118"
                fill="none"
                stroke="rgba(10,36,68,0.2)"
                strokeWidth="0.6"
                strokeLinecap="round"
              />
              <path
                d="M 332 104 Q 350 96 364 102"
                fill="none"
                stroke="rgba(255,255,255,0.2)"
                strokeWidth="0.55"
                strokeLinecap="round"
              />
              <path
                d="M 48 118 Q 62 110 74 114"
                fill="none"
                stroke="rgba(255,255,255,0.15)"
                strokeWidth="0.5"
                strokeLinecap="round"
              />
            </svg>
          )}

          {/* 4 molded brick studs with embossed LEGO logo in Realism mode */}
          <div className="fv-studs" aria-hidden="true">
            {[0, 1, 2, 3].map((idx) => (
              <span key={idx} className="fv-stud">
                {isReal && <span className="fv-stud-logo">LEGO</span>}
              </span>
            ))}
          </div>

          <div className="fv-swatch-meta">
            <strong>{isReal ? "Tabletop Realism" : "Flat Digital"}</strong>
            <span>
              {isReal
                ? "Molded LEGO stud logos, soft seams, subtle smudges & micro-scratches"
                : "Blank studs, razor-sharp edges, sterile uniform plastic"}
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
      {/* Stacked isometric/diagonal BrickLink Studio -> Studio Booth windows */}
      <div className="fv-iso-stage">
        {/* Back-left diagonal BrickLink Studio window (moving/snapping brick) */}
        <div className="fv-iso-window fv-iso-studio" aria-label="BrickLink Studio editing window">
          <div className="fv-iso-bar">
            <span className="fv-iso-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="fv-iso-title">BrickLink Studio — Blacksmith.io</span>
            <span className="fv-iso-saved">{shortcut.replace("O", "S")} Saved</span>
          </div>
          <div className="fv-iso-canvas">
            <svg viewBox="0 0 220 112" className="fv-iso-svg" aria-hidden="true">
              {/* Studio stud grid */}
              <polygon points="110,16 206,62 110,104 14,62" fill="rgba(255,255,255,0.035)" stroke="rgba(160,174,195,0.18)" strokeWidth="1" />
              <line x1="62" y1="39" x2="158" y2="83" stroke="rgba(160,174,195,0.14)" strokeWidth="0.8" />
              <line x1="158" y1="39" x2="62" y2="83" stroke="rgba(160,174,195,0.14)" strokeWidth="0.8" />

              {/* Static base blue brick */}
              <polygon points="74,62 110,45 146,62 110,79" fill="#3a97d4" />
              <polygon points="74,62 110,79 110,94 74,77" fill="#236a9c" />
              <polygon points="110,79 146,62 146,77 110,94" fill="#184e75" />

              {/* Animated brick sliding & snapping into place in BrickLink Studio */}
              <g className="fv-moving-brick">
                <polygon points="90,39 114,27 138,39 114,51" fill="#ffd24d" stroke="#7dd3fc" strokeWidth="1.2" />
                <polygon points="90,39 114,51 114,64 90,52" fill="#dfa01a" />
                <polygon points="114,51 138,39 138,52 114,64" fill="#b3780b" />
              </g>
            </svg>
          </div>
        </div>

        {/* Front-right stacked diagonal Studio Booth window with live reload toast */}
        <div className="fv-iso-window fv-iso-booth" aria-label="Studio Booth reload prompt">
          <div className="fv-iso-bar">
            <img src="/brand-icon.png" alt="" width={14} height={14} aria-hidden="true" />
            <span className="fv-iso-title">Studio Booth — Live Stage</span>
            <span className={`fv-iso-status ${reloaded ? "is-done" : ""}`}>
              {reloaded ? "Synced" : "Update ready"}
            </span>
          </div>
          <div className={`fv-iso-toast ${reloaded ? "is-done" : ""}`}>
            <div className="fv-iso-toast-copy">
              <strong>{reloaded ? "Model reloaded — Stage kept" : "Saved in BrickLink Studio"}</strong>
              <span>
                {reloaded
                  ? "Camera, lights, and backdrop stayed intact."
                  : "Updated bricks detected in Blacksmith.io"}
              </span>
            </div>
            <button
              type="button"
              className="fv-reload-btn"
              onClick={() => setReloaded((prev) => !prev)}
            >
              {reloaded ? <Check size={12} aria-hidden="true" /> : <RefreshCw size={12} aria-hidden="true" />}
              <span>{reloaded ? "Synced" : "Reload"}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="fv-packs-row">
        <span className="fv-pack-tag">BrickLink Studio Parts</span>
        <span className="fv-pack-tag">Custom Decals</span>
        <span className="fv-pack-tag">+ Fabuland Pack (.zip)</span>
      </div>
    </div>
  );
}

function BatchExportVisual() {
  const [wipe, setWipe] = useState(50);

  return (
    <div className="feature-visual-surface">
      {/* Dedicated non-overlapping label bar ABOVE the wipe viewport so the slider never covers labels */}
      <div className="fv-wipe-header">
        <span className="fv-wipe-label">
          <span className="fv-wipe-dot is-cool" aria-hidden="true" />
          Studio Softbox
        </span>
        <span className="fv-wipe-hint">Drag slider to compare</span>
        <span className="fv-wipe-label">
          Warm Dawn
          <span className="fv-wipe-dot is-warm" aria-hidden="true" />
        </span>
      </div>

      <div className="fv-wipe-box">
        <div className="fv-wipe-layer">
          <img
            src="/examples/compare-dawn.png"
            alt="Example brick build rendered under Warm Dawn lighting"
            className="fv-wipe-img"
            draggable={false}
          />
        </div>
        <div
          className="fv-wipe-layer"
          style={{ clipPath: `inset(0 ${100 - wipe}% 0 0)` }}
        >
          <img
            src="/examples/compare-softbox.png"
            alt="Example brick build rendered under Studio Softbox lighting"
            className="fv-wipe-img"
            draggable={false}
          />
        </div>
        <div className="fv-wipe-line" style={{ left: `${wipe}%` }} aria-hidden="true">
          <span className="fv-wipe-handle">
            <SlidersHorizontal size={12} />
          </span>
        </div>
        <input
          type="range"
          min={6}
          max={94}
          value={wipe}
          onChange={(e) => setWipe(Number(e.target.value))}
          className="fv-wipe-range"
          aria-label="Drag split-screen comparison slider between Studio Softbox and Warm Dawn renders"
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
