"use client";

import React, { useEffect, useState } from "react";
import { Check, Layers, RefreshCw, SlidersHorizontal, Sun } from "lucide-react";
import { usePlatform } from "./PlatformProvider";
import { IsoLegoBrick, LegoStudLogoSvg, isoProject, type IsoConfig } from "./IsometricLego";
import { PLATFORM_COPY } from "@/content/copy";
import type { FeatureChapter } from "@/content/copy";

type FocusPlane = "front" | "mid" | "back";

function LiveStageVisual() {
  const [angle, setAngle] = useState(135);
  const [focusPlane, setFocusPlane] = useState<FocusPlane>("mid");

  const rad = (angle * Math.PI) / 180;
  // Elliptical orbital path around the 3-brick tabletop stage
  const orbitCx = 210;
  const orbitCy = 114;
  const orbitRx = 152;
  const orbitRy = 58;
  const lightX = orbitCx + Math.cos(rad) * orbitRx;
  const lightY = orbitCy + Math.sin(rad) * orbitRy;
  // Depth along camera view axis: -1 = far back behind bricks, +1 = foreground in front of all bricks
  const lightDepth = Math.sin(rad);
  const lightScale = 0.84 + (lightDepth + 1) * 0.18;
  // Directional ground shadow cast opposite the light source
  const shadowDx = -Math.cos(rad) * 20;
  const shadowDy = -Math.sin(rad) * 7;

  // Dynamic face shading shifts as light orbits left <-> right
  const rightLit = Math.cos(rad) > 0;

  const cfg: IsoConfig = { originX: 210, originY: 112, studPx: 21 };

  const focusMeta: Record<FocusPlane, { label: string; cx: number; cy: number }> = {
    front: {
      label: "Foreground 2×2 · f/2.0",
      cx: isoProject(-1.8, 2.2, 2.6, cfg)[0],
      cy: isoProject(-1.8, 2.2, 2.6, cfg)[1],
    },
    mid: {
      label: "Center 2×2 · f/2.8",
      cx: isoProject(0.9, 0.9, 2.6, cfg)[0],
      cy: isoProject(0.9, 0.9, 2.6, cfg)[1],
    },
    back: {
      label: "Rear 2×2 · f/2.8",
      cx: isoProject(3.5, -1.6, 2.6, cfg)[0],
      cy: isoProject(3.5, -1.6, 2.6, cfg)[1],
    },
  };

  const blurFor = (plane: FocusPlane): string => {
    if (plane === focusPlane) return "none";
    if (focusPlane === "mid") return "blur(1.9px)";
    if (plane === "mid") return "blur(1.7px)";
    return "blur(3.2px)";
  };

  const active = focusMeta[focusPlane];

  const backCenter = isoProject(3.5, -1.6, 0, cfg);
  const midCenter = isoProject(0.9, 0.9, 0, cfg);
  const frontCenter = isoProject(-1.8, 2.2, 0, cfg);

  const renderLightOrb = () => (
    <g
      key="orbit-light"
      className="fv-orbit-sun"
      aria-hidden="true"
      transform={`translate(${lightX.toFixed(1)}, ${lightY.toFixed(1)}) scale(${lightScale.toFixed(2)})`}
    >
      <circle cx="0" cy="0" r="17" fill="rgba(255, 217, 119, 0.16)" />
      <circle cx="0" cy="0" r="11" fill="rgba(62, 174, 230, 0.28)" />
      <circle cx="0" cy="0" r="6" fill="#ffdf7e" stroke="#ffffff" strokeWidth="1.4" />
    </g>
  );

  // Depth-sorted scene layers so the orbiting light cleanly passes BEHIND bricks in the rear
  // and moves ON TOP of the yellow & red bricks when orbiting through the foreground!
  const layers: { key: string; depth: number; node: React.ReactNode }[] = [
    {
      key: "back-brick",
      depth: -0.45,
      node: (
        <g
          key="back-brick"
          className="fv-clickable-brick"
          onClick={() => setFocusPlane("back")}
          style={{ filter: blurFor("back"), transition: "filter 220ms ease" }}
        >
          <ellipse
            cx={backCenter[0] + shadowDx * 0.75}
            cy={backCenter[1] + 5 + shadowDy * 0.75}
            rx="34"
            ry="12"
            fill="rgba(5, 9, 16, 0.45)"
          />
          <IsoLegoBrick
            x={2.5}
            y={-2.6}
            z={0}
            dx={2}
            dy={2}
            dzPlates={3}
            cfg={cfg}
            palette={{
              top: "#4db8f0",
              left: rightLit ? "#1d6396" : "#2e8ac8",
              right: rightLit ? "#2a84c2" : "#17507a",
              rim: "rgba(255,255,255,0.34)",
            }}
          />
        </g>
      ),
    },
    {
      key: "mid-brick",
      depth: 0.0,
      node: (
        <g
          key="mid-brick"
          className="fv-clickable-brick"
          onClick={() => setFocusPlane("mid")}
          style={{ filter: blurFor("mid"), transition: "filter 220ms ease" }}
        >
          <ellipse
            cx={midCenter[0] + shadowDx}
            cy={midCenter[1] + 6 + shadowDy}
            rx="38"
            ry="14"
            fill="rgba(5, 9, 16, 0.52)"
          />
          <IsoLegoBrick
            x={-0.1}
            y={-0.1}
            z={0}
            dx={2}
            dy={2}
            dzPlates={3}
            cfg={cfg}
            palette={{
              top: "#ffd24c",
              left: rightLit ? "#c48812" : "#e8aa20",
              right: rightLit ? "#e3a61e" : "#a8710a",
              rim: "rgba(255,255,255,0.46)",
            }}
          />
        </g>
      ),
    },
    {
      key: "front-brick",
      depth: 0.35,
      node: (
        <g
          key="front-brick"
          className="fv-clickable-brick"
          onClick={() => setFocusPlane("front")}
          style={{ filter: blurFor("front"), transition: "filter 220ms ease" }}
        >
          <ellipse
            cx={frontCenter[0] + shadowDx * 1.1}
            cy={frontCenter[1] + 6 + shadowDy * 1.1}
            rx="38"
            ry="14"
            fill="rgba(5, 9, 16, 0.56)"
          />
          <IsoLegoBrick
            x={-2.8}
            y={1.2}
            z={0}
            dx={2}
            dy={2}
            dzPlates={3}
            cfg={cfg}
            palette={{
              top: "#ef4e4e",
              left: rightLit ? "#a62222" : "#d43333",
              right: rightLit ? "#c93030" : "#8b1919",
              rim: "rgba(255,255,255,0.36)",
            }}
          />
        </g>
      ),
    },
    {
      key: "orbit-light",
      depth: lightDepth,
      node: renderLightOrb(),
    },
  ];

  layers.sort((a, b) => a.depth - b.depth);

  return (
    <div className="feature-visual-surface">
      <div className="fv-stage-card">
        <div className="fv-stage-top-hint">
          <span>Click any brick to focus</span>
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
              <stop offset="0%" stopColor="rgba(125, 206, 255, 0.34)" />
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

          {/* Rear half of light orbit ring (passes behind bricks) */}
          <path
            d={`M ${orbitCx - orbitRx} ${orbitCy} A ${orbitRx} ${orbitRy} 0 0 1 ${orbitCx + orbitRx} ${orbitCy}`}
            fill="none"
            stroke="rgba(125, 211, 252, 0.18)"
            strokeDasharray="3 5"
            strokeWidth="1.1"
          />

          {/* Subtle ray guide line when light is in rear half */}
          {lightDepth <= 0.35 && (
            <line
              x1={lightX}
              y1={lightY}
              x2={midCenter[0]}
              y2={midCenter[1] - 12}
              stroke="rgba(125, 211, 252, 0.22)"
              strokeDasharray="3 4"
              strokeWidth="1.1"
            />
          )}

          {/* Depth-sorted bricks & light source */}
          {layers.map((item) => item.node)}

          {/* Front half of light orbit ring (passes in front of bricks) */}
          <path
            d={`M ${orbitCx - orbitRx} ${orbitCy} A ${orbitRx} ${orbitRy} 0 0 0 ${orbitCx + orbitRx} ${orbitCy}`}
            fill="none"
            stroke="rgba(125, 211, 252, 0.28)"
            strokeDasharray="3 5"
            strokeWidth="1.2"
          />

          {/* Animated DOF Focus Reticle */}
          <g
            style={{
              transform: `translate(${active.cx.toFixed(1)}px, ${active.cy.toFixed(1)}px)`,
              transition: "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)",
              pointerEvents: "none",
            }}
          >
            <circle cx="0" cy="0" r="18" fill="rgba(62, 174, 230, 0.1)" stroke="#3eaee6" strokeWidth="1.8" />
            <circle cx="0" cy="0" r="24" fill="none" stroke="rgba(62, 174, 230, 0.28)" strokeWidth="3" />
            <line x1="-24" y1="0" x2="-15" y2="0" stroke="#7dd3fc" strokeWidth="1.5" />
            <line x1="15" y1="0" x2="24" y2="0" stroke="#7dd3fc" strokeWidth="1.5" />
            <line x1="0" y1="-24" x2="0" y2="-15" stroke="#7dd3fc" strokeWidth="1.5" />
            <line x1="0" y1="15" x2="0" y2="24" stroke="#7dd3fc" strokeWidth="1.5" />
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
          {/* Subtle organic surface smudges & micro-scratches SVG overlay (NO diagonal banding) */}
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

              <ellipse cx="295" cy="118" rx="48" ry="30" transform="rotate(-18 295 118)" fill="url(#smudgeA)" />
              <ellipse cx="145" cy="128" rx="42" ry="22" transform="rotate(14 145 128)" fill="url(#smudgeB)" />
              <ellipse cx="330" cy="48" rx="34" ry="20" transform="rotate(24 330 48)" fill="url(#smudgeA)" />

              <path d="M 248 92 Q 266 86 286 95" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.7" strokeLinecap="round" />
              <path d="M 272 134 Q 294 128 318 119" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="0.6" strokeLinecap="round" />
              <path d="M 96 106 Q 112 114 134 110" fill="none" stroke="rgba(255,255,255,0.17)" strokeWidth="0.55" strokeLinecap="round" />
              <path d="M 192 98 Q 204 108 214 118" fill="none" stroke="rgba(10,36,68,0.2)" strokeWidth="0.6" strokeLinecap="round" />
              <path d="M 332 104 Q 350 96 364 102" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="0.55" strokeLinecap="round" />
              <path d="M 48 118 Q 62 110 74 114" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="0.5" strokeLinecap="round" />
            </svg>
          )}

          {/* 4 molded brick studs using exact official LDraw LEGO stud wordmark paths */}
          <div className="fv-studs" aria-hidden="true">
            {[0, 1, 2, 3].map((idx) => (
              <span key={idx} className="fv-stud">
                {isReal && <LegoStudLogoSvg className="fv-stud-logo-svg" />}
              </span>
            ))}
          </div>

          <div className="fv-swatch-meta">
            <strong>{isReal ? "Tabletop Realism" : "Flat CGI"}</strong>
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

type SyncPhase = "idle" | "changed" | "reloaded";

function StudioCompanionVisual() {
  const { activeDesktop } = usePlatform();
  const [phase, setPhase] = useState<SyncPhase>("idle");
  const shortcut = PLATFORM_COPY[activeDesktop].openShortcut;

  // Synchronized live loop:
  // 1. Brick sits snapped in BrickLink Studio ("idle" -> Booth is in sync)
  // 2. Brick slides & snaps to new stud in Studio ("changed" -> Booth immediately pops "Changes detected")
  // 3. Reloading syncs Booth while keeping camera & lights locked ("reloaded")
  useEffect(() => {
    const delays: Record<SyncPhase, number> = {
      idle: 1800,
      changed: 3400,
      reloaded: 2100,
    };
    const nextPhase: Record<SyncPhase, SyncPhase> = {
      idle: "changed",
      changed: "reloaded",
      reloaded: "idle",
    };
    const id = window.setTimeout(() => {
      setPhase(nextPhase[phase]);
    }, delays[phase]);
    return () => window.clearTimeout(id);
  }, [phase]);

  const brickMoved = phase === "changed" || phase === "reloaded";
  const studioCfg: IsoConfig = { originX: 112, originY: 64, studPx: 17 };

  const handleReloadClick = () => {
    if (phase === "changed") {
      setPhase("reloaded");
    } else {
      setPhase("changed");
    }
  };

  return (
    <div className="feature-visual-surface">
      {/* Stacked parallel ISOMETRIC BrickLink Studio -> Studio Booth windows */}
      <div className="fv-iso-stage">
        {/* Back-left isometric BrickLink Studio window */}
        <div className="fv-iso-window fv-iso-studio" aria-label="BrickLink Studio editing window">
          <div className="fv-iso-bar">
            <span className="fv-iso-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="fv-iso-title">BrickLink Studio — Blacksmith.io</span>
            <span className={`fv-iso-saved ${phase === "changed" ? "is-flash" : ""}`}>
              {phase === "changed" ? `${shortcut.replace("O", "S")} Saved` : "Editing"}
            </span>
          </div>
          <div className="fv-iso-canvas">
            <svg viewBox="0 0 220 112" className="fv-iso-svg" aria-hidden="true">
              {/* Isometric Studio stud grid */}
              <polygon
                points="112,18 204,64 112,108 20,64"
                fill="rgba(255,255,255,0.03)"
                stroke="rgba(160,174,195,0.2)"
                strokeWidth="1"
              />
              <line x1="66" y1="41" x2="158" y2="86" stroke="rgba(160,174,195,0.14)" strokeWidth="0.8" />
              <line x1="158" y1="41" x2="66" y2="86" stroke="rgba(160,174,195,0.14)" strokeWidth="0.8" />

              {/* Exact-scale base Blue 2x4 brick */}
              <IsoLegoBrick
                x={-1}
                y={-2}
                z={0}
                dx={2}
                dy={4}
                dzPlates={3}
                cfg={studioCfg}
                palette={{
                  top: "#45a6e6",
                  left: "#2474ab",
                  right: "#19537d",
                  rim: "rgba(255,255,255,0.34)",
                }}
              />

              {/* Yellow 2x2 brick sliding between exact interlocking stud slots */}
              <g
                className={`fv-sync-brick ${brickMoved ? "is-moved" : ""}`}
                style={{
                  transform: brickMoved ? "translate(-14.7px, 8.5px)" : "translate(0px, 0px)",
                  transition: "transform 650ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                <IsoLegoBrick
                  x={-1}
                  y={-2}
                  z={3}
                  dx={2}
                  dy={2}
                  dzPlates={3}
                  cfg={studioCfg}
                  palette={{
                    top: "#ffd24d",
                    left: "#dfa01a",
                    right: "#b3780b",
                    rim: phase === "changed" ? "#7dd3fc" : "rgba(255,255,255,0.45)",
                  }}
                />
              </g>
            </svg>
          </div>
        </div>

        {/* Front-right stacked parallel isometric Studio Booth window */}
        <div
          className={`fv-iso-window fv-iso-booth ${phase === "changed" ? "is-alert" : ""}`}
          aria-label="Studio Booth live reload notification"
        >
          <div className="fv-iso-bar">
            <img src="/brand-icon.png" alt="" width={14} height={14} aria-hidden="true" />
            <span className="fv-iso-title">Studio Booth — Live Stage</span>
            <span
              className={`fv-iso-status ${
                phase === "changed" ? "is-alert" : phase === "reloaded" ? "is-done" : ""
              }`}
            >
              {phase === "changed"
                ? "Changes detected"
                : phase === "reloaded"
                ? "Reloaded"
                : "Watching"}
            </span>
          </div>
          <div
            className={`fv-iso-toast ${
              phase === "changed" ? "is-alert" : phase === "reloaded" ? "is-done" : ""
            }`}
          >
            <div className="fv-iso-toast-copy">
              <strong>
                {phase === "changed"
                  ? "Changes detected"
                  : phase === "reloaded"
                  ? "Model reloaded — Stage kept"
                  : "Synced with Blacksmith.io"}
              </strong>
              <span>
                {phase === "changed"
                  ? "Part moved in Studio. Reload without losing your camera or lights."
                  : phase === "reloaded"
                  ? "Updated bricks loaded. Framing & lighting stayed locked."
                  : "Save in BrickLink Studio to update this stage."}
              </span>
            </div>
            <button type="button" className="fv-reload-btn" onClick={handleReloadClick}>
              {phase === "reloaded" ? (
                <Check size={12} aria-hidden="true" />
              ) : (
                <RefreshCw size={12} aria-hidden="true" />
              )}
              <span>{phase === "changed" ? "Reload" : phase === "reloaded" ? "Synced" : "Test"}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="fv-packs-row">
        <span className="fv-pack-tag">PartDesigner Decals</span>
        <span className="fv-pack-tag">Studio Cameras</span>
        <span className="fv-pack-tag">Custom Packs (.zip)</span>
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
          <span className="fv-queue-name">Transparent Cutout + Shadow</span>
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
