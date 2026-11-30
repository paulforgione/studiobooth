"use client";

import React, { useState } from "react";
import {
  Camera,
  Crosshair,
  FolderOpen,
  Image as ImageIcon,
  ListOrdered,
  ListPlus,
  Play,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
} from "lucide-react";
import { usePlatform } from "./PlatformProvider";
import { IsoLegoBrick, isoProject, type IsoConfig } from "./IsometricLego";
import { PLATFORM_COPY } from "@/content/copy";
import type { DesktopPlatform } from "@/lib/platform";
import type { PlatformScreenshotMap } from "@/lib/screenshots";

type LightingMood = "studio_softbox" | "warm_dawn" | "outdoor_piazza" | "dramatic_rim";
type BackdropMode = "seamless" | "transparent";

interface AppShowcaseProps {
  screenshots: PlatformScreenshotMap;
}

const LIGHTING_PRESETS: { id: LightingMood; name: string; tag: string }[] = [
  { id: "studio_softbox", name: "Studio Softbox", tag: "Balanced" },
  { id: "warm_dawn", name: "Warm Dawn", tag: "Golden" },
  { id: "outdoor_piazza", name: "Outdoor Piazza", tag: "Daylight" },
  { id: "dramatic_rim", name: "Dramatic Rim", tag: "Contrast" },
];

function WindowTitleBar({
  platform,
  title,
}: {
  platform: DesktopPlatform;
  title: string;
}) {
  if (platform === "mac") {
    return (
      <div className="os-titlebar os-titlebar-mac" aria-label="macOS window bar">
        <div className="mac-traffic-lights" aria-hidden="true">
          <span className="mac-dot mac-close" />
          <span className="mac-dot mac-min" />
          <span className="mac-dot mac-max" />
        </div>
        <span className="os-title-text">{title}</span>
        <span className="os-title-spacer" aria-hidden="true" />
      </div>
    );
  }

  if (platform === "windows") {
    return (
      <div className="os-titlebar os-titlebar-win" aria-label="Windows window bar">
        <div className="win-title-left">
          <img
            className="mini-brand-icon"
            src="/brand-icon.png"
            alt=""
            width={16}
            height={16}
            aria-hidden="true"
          />
          <span className="os-title-text">{title}</span>
        </div>
        <div className="win-controls" aria-hidden="true">
          <span className="win-btn">&#x2212;</span>
          <span className="win-btn">&#x25A1;</span>
          <span className="win-btn win-close">&#x2715;</span>
        </div>
      </div>
    );
  }

  return (
    <div className="os-titlebar os-titlebar-linux" aria-label="Linux window bar">
      <div className="linux-left" aria-hidden="true">
        <span className="linux-menu-pill">Menu</span>
      </div>
      <span className="os-title-text">{title}</span>
      <div className="linux-controls" aria-hidden="true">
        <span className="linux-btn">&#x2212;</span>
        <span className="linux-btn">&#x25A1;</span>
        <span className="linux-btn linux-close">&#x2715;</span>
      </div>
    </div>
  );
}

/**
 * Exact to-scale interlocking isometric LEGO MOC built from real 20:24:8 LDU stud/brick/plate
 * geometry that responds live to lighting, stud logo, depth-of-field, and backdrop controls.
 */
function InteractiveBrickModel({
  lighting,
  studLogos,
  dofEnabled,
}: {
  lighting: LightingMood;
  studLogos: boolean;
  dofEnabled: boolean;
}) {
  const palettes: Record<
    LightingMood,
    {
      topBlue: string;
      leftBlue: string;
      rightBlue: string;
      topYellow: string;
      leftYellow: string;
      rightYellow: string;
      topWhite: string;
      leftWhite: string;
      rightWhite: string;
      topTile: string;
      leftTile: string;
      rightTile: string;
      shadow: string;
      rim: string;
      glow: string;
    }
  > = {
    studio_softbox: {
      topBlue: "#4db8f0",
      leftBlue: "#2682be",
      rightBlue: "#1b5e8f",
      topYellow: "#ffd24d",
      leftYellow: "#e0a51d",
      rightYellow: "#b87f0c",
      topWhite: "#f4f7fb",
      leftWhite: "#cfd7e3",
      rightWhite: "#9ea9bc",
      topTile: "#d8eefb",
      leftTile: "#8cc4e4",
      rightTile: "#649ec2",
      shadow: "rgba(9, 13, 22, 0.44)",
      rim: "rgba(255, 255, 255, 0.36)",
      glow: "rgba(218, 236, 255, 0.22)",
    },
    warm_dawn: {
      topBlue: "#59a8d8",
      leftBlue: "#366c9c",
      rightBlue: "#1f3e63",
      topYellow: "#ffca5c",
      leftYellow: "#de8d24",
      rightYellow: "#9c5711",
      topWhite: "#fff1de",
      leftWhite: "#e0c2a4",
      rightWhite: "#9a7c66",
      topTile: "#ffe2be",
      leftTile: "#d8a87e",
      rightTile: "#9e6e4a",
      shadow: "rgba(38, 17, 7, 0.5)",
      rim: "rgba(255, 204, 128, 0.55)",
      glow: "rgba(255, 178, 92, 0.28)",
    },
    outdoor_piazza: {
      topBlue: "#57c5ff",
      leftBlue: "#2291d4",
      rightBlue: "#17679e",
      topYellow: "#ffe05c",
      leftYellow: "#e8b020",
      rightYellow: "#bd860f",
      topWhite: "#ffffff",
      leftWhite: "#dce5f2",
      rightWhite: "#aab8ce",
      topTile: "#e8f6ff",
      leftTile: "#9cd2f2",
      rightTile: "#6faad0",
      shadow: "rgba(18, 35, 62, 0.35)",
      rim: "rgba(255, 255, 255, 0.5)",
      glow: "rgba(166, 224, 255, 0.3)",
    },
    dramatic_rim: {
      topBlue: "#3378a8",
      leftBlue: "#163c5e",
      rightBlue: "#0d2238",
      topYellow: "#e6a622",
      leftYellow: "#9e660c",
      rightYellow: "#5c3906",
      topWhite: "#cfd9e6",
      leftWhite: "#7c899c",
      rightWhite: "#485263",
      topTile: "#8cc6e8",
      leftTile: "#44789c",
      rightTile: "#284b66",
      shadow: "rgba(0, 0, 0, 0.68)",
      rim: "rgba(116, 212, 255, 0.85)",
      glow: "rgba(72, 184, 255, 0.25)",
    },
  };

  const p = palettes[lighting];
  const cfg: IsoConfig = { originX: 218, originY: 112, studPx: 25 };
  // Focus reticle centered on the hero interlocking Yellow 2x2 brick top
  const [retX, retY] = isoProject(2.0, 2.0, 9.2, cfg);

  return (
    <svg
      viewBox="0 0 420 260"
      className="mock-brick-svg"
      role="img"
      aria-label="To-scale interlocking LEGO brick model responding to Studio Booth lighting settings"
    >
      <defs>
        <radialGradient id="stageGlow" cx="50%" cy="46%" r="54%">
          <stop offset="0%" stopColor={p.glow} />
          <stop offset="100%" stopColor="rgba(0,0,0,0)" />
        </radialGradient>
        <filter id="softBlur" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>

      <ellipse cx="210" cy="140" rx="165" ry="92" fill="url(#stageGlow)" />

      {/* Ground contact shadow aligned beneath the interlocking base */}
      <ellipse
        cx={lighting === "warm_dawn" ? 198 : 210}
        cy="192"
        rx="116"
        ry="34"
        fill={p.shadow}
        filter="url(#softBlur)"
      />

      {/* 1. Rear-left White 2x4 base brick (z: 0..3) — softly blurs when DOF is active */}
      <g style={dofEnabled ? { filter: "url(#softBlur)", opacity: 0.92 } : undefined}>
        <IsoLegoBrick
          x={0}
          y={0}
          z={0}
          dx={2}
          dy={4}
          dzPlates={3}
          cfg={cfg}
          studLogos={studLogos}
          hiddenStuds={new Set(["0,1", "0,2", "1,1", "1,2"])}
          palette={{
            top: p.topWhite,
            left: p.leftWhite,
            right: p.rightWhite,
            rim: p.rim,
            logoInk: "rgba(92, 108, 130, 0.45)",
          }}
        />
      </g>

      {/* 2. Front-right Blue 2x4 base brick (z: 0..3) locked flush beside the white base */}
      <IsoLegoBrick
        x={2}
        y={1}
        z={0}
        dx={2}
        dy={4}
        dzPlates={3}
        cfg={cfg}
        studLogos={studLogos}
        hiddenStuds={new Set(["0,0", "0,1", "1,0", "1,1"])}
        palette={{
          top: p.topBlue,
          left: p.leftBlue,
          right: p.rightBlue,
          rim: p.rim,
          logoInk: "rgba(255, 255, 255, 0.56)",
        }}
      />

      {/* 3. Interlocking Blue 4x2 bridge brick (z: 3..6) locked squarely across BOTH base bricks */}
      <IsoLegoBrick
        x={0}
        y={1}
        z={3}
        dx={4}
        dy={2}
        dzPlates={3}
        cfg={cfg}
        studLogos={studLogos}
        hiddenStuds={new Set(["1,0", "1,1", "2,0", "2,1"])}
        palette={{
          top: p.topBlue,
          left: p.leftBlue,
          right: p.rightBlue,
          rim: p.rim,
          logoInk: "rgba(255, 255, 255, 0.58)",
        }}
      />

      {/* 4. Hero Yellow 2x2 brick (z: 6..9) snapped onto the center studs of the interlocking bridge */}
      <IsoLegoBrick
        x={1}
        y={1}
        z={6}
        dx={2}
        dy={2}
        dzPlates={3}
        cfg={cfg}
        studLogos={studLogos}
        hiddenStuds={new Set(["0,0", "0,1"])}
        palette={{
          top: p.topYellow,
          left: p.leftYellow,
          right: p.rightYellow,
          rim: p.rim,
          logoInk: "rgba(128, 78, 0, 0.46)",
        }}
      />

      {/* 5. Smooth 1x2 canopy tile (z: 9..10, 1 plate tall, studless) locked onto the Yellow 2x2 */}
      <IsoLegoBrick
        x={1}
        y={1}
        z={9}
        dx={1}
        dy={2}
        dzPlates={1}
        cfg={cfg}
        showStuds={false}
        palette={{
          top: p.topTile,
          left: p.leftTile,
          right: p.rightTile,
          rim: p.rim,
        }}
      />

      {/* Focus reticle locked onto the hero Yellow brick when Depth of Field is active */}
      {dofEnabled && (
        <g aria-hidden="true">
          <circle cx={retX} cy={retY} r="15" fill="none" stroke="#3eaee6" strokeWidth="1.8" />
          <circle cx={retX} cy={retY} r="21" fill="none" stroke="rgba(62, 174, 230, 0.35)" strokeWidth="3.5" />
          <line x1={retX} y1={retY - 21} x2={retX} y2={retY - 13} stroke="#3eaee6" strokeWidth="1.5" />
          <line x1={retX} y1={retY + 13} x2={retX} y2={retY + 21} stroke="#3eaee6" strokeWidth="1.5" />
          <line x1={retX - 21} y1={retY} x2={retX - 13} y2={retY} stroke="#3eaee6" strokeWidth="1.5" />
          <line x1={retX + 13} y1={retY} x2={retX + 21} y2={retY} stroke="#3eaee6" strokeWidth="1.5" />
        </g>
      )}
    </svg>
  );
}

export function AppShowcase({ screenshots }: AppShowcaseProps) {
  const { activeDesktop } = usePlatform();
  const [lighting, setLighting] = useState<LightingMood>("studio_softbox");
  const [backdrop, setBackdrop] = useState<BackdropMode>("seamless");
  const [studLogos, setStudLogos] = useState(true);
  const [dofEnabled, setDofEnabled] = useState(true);

  const platformCopy = PLATFORM_COPY[activeDesktop];
  const screenshotSrc = screenshots[activeDesktop];

  return (
    <div className={`app-window app-window-${activeDesktop}`}>
      <WindowTitleBar platform={activeDesktop} title={platformCopy.windowTitle} />

      {screenshotSrc ? (
        <div className="app-screenshot-wrap">
          <img
            src={screenshotSrc}
            alt={`Studio Booth desktop app running on ${activeDesktop}`}
            className="app-screenshot-img"
          />
        </div>
      ) : (
        <div className="mock-app-shell">
          {/* App Topbar matching real Studio Booth layout — non-interactive chrome subtly muted */}
          <div className="mock-topbar">
            <div className="mock-topbar-left">
              <div className="mock-brand">
                <img
                  className="mini-brand-icon"
                  src="/brand-icon.png"
                  alt=""
                  width={20}
                  height={20}
                  aria-hidden="true"
                />
                <span className="mock-brand-name">Studio Booth</span>
              </div>
              <span className="mock-divider mock-static-hide-mobile" />
              <span className="mock-tool mock-static mock-static-hide-mobile" aria-hidden="true">
                <FolderOpen size={13} />
                <span>Open</span>
              </span>
              <span className="mock-tool mock-static mock-static-hide-mobile" aria-hidden="true">
                <RotateCcw size={13} />
                <span>Fit View</span>
              </span>
              <button
                type="button"
                className={`mock-tool mock-tool-interactive ${dofEnabled ? "is-active" : ""}`}
                onClick={() => setDofEnabled((v) => !v)}
                aria-pressed={dofEnabled}
              >
                <Crosshair size={13} aria-hidden="true" />
                <span>Focus</span>
              </button>
            </div>

            <div className="mock-topbar-right">
              <span className="mock-gpu-badge mock-static">
                <span className="mock-gpu-dot" aria-hidden="true" />
                <span>{platformCopy.gpuStatus}</span>
              </span>
              <span className="mock-tool mock-static mock-static-hide-mobile" aria-hidden="true">
                <ListOrdered size={13} />
                <span>Queue</span>
                <span className="mock-queue-count">3</span>
              </span>
              <span className="mock-tool mock-static mock-static-hide-mobile" aria-hidden="true">
                <Settings size={13} />
                <span>Settings</span>
              </span>
            </div>
          </div>

          {/* Main Split Workspace */}
          <div className="mock-workspace">
            {/* Viewport */}
            <div className={`mock-viewport mock-lighting-${lighting}`}>
              <div className="mock-viewport-hud">
                <span className="mock-hud-pill">
                  <span className="mock-live-dot" aria-hidden="true" />
                  <strong>Live Preview</strong>
                  <span>{LIGHTING_PRESETS.find((l) => l.id === lighting)?.name}</span>
                </span>
                <span className="mock-hud-pill mock-hud-hint">
                  Try the highlighted controls
                </span>
              </div>

              <div
                className={`mock-stage-frame ${
                  backdrop === "transparent" ? "mock-checkerboard" : ""
                }`}
              >
                <InteractiveBrickModel
                  lighting={lighting}
                  studLogos={studLogos}
                  dofEnabled={dofEnabled}
                />
              </div>

              {/* Bottom Session Strip (non-interactive preview chrome, muted) */}
              <div className="mock-history-strip mock-static" aria-hidden="true">
                <span className="mock-history-label">Session Renders</span>
                <div className="mock-history-thumbs">
                  <span className="mock-thumb is-active">Hero 3/4</span>
                  <span className="mock-thumb">Cockpit Macro</span>
                  <span className="mock-thumb">Cutout PNG</span>
                </div>
              </div>
            </div>

            {/* Right Stage Inspector */}
            <div className="mock-inspector" aria-label="Interactive Stage Inspector preview">
              <div className="mock-inspector-section">
                <div className="mock-section-title">
                  <Sun size={12} aria-hidden="true" />
                  <span>Lighting</span>
                  <span className="mock-interactive-tag">Interactive</span>
                </div>
                <div className="mock-lighting-grid">
                  {LIGHTING_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={`mock-light-card ${lighting === preset.id ? "is-active" : ""}`}
                      onClick={() => setLighting(preset.id)}
                      aria-pressed={lighting === preset.id}
                    >
                      <span>{preset.name}</span>
                      <small>{preset.tag}</small>
                    </button>
                  ))}
                </div>
              </div>

              <div className="mock-inspector-section">
                <div className="mock-section-title">
                  <ImageIcon size={12} aria-hidden="true" />
                  <span>Backdrop</span>
                </div>
                <div className="mock-segmented">
                  <button
                    type="button"
                    className={backdrop === "seamless" ? "is-active" : ""}
                    onClick={() => setBackdrop("seamless")}
                  >
                    Infinity Curve
                  </button>
                  <button
                    type="button"
                    className={backdrop === "transparent" ? "is-active" : ""}
                    onClick={() => setBackdrop("transparent")}
                  >
                    Transparent
                  </button>
                </div>
              </div>

              <div className="mock-inspector-section">
                <div className="mock-section-title">
                  <Sparkles size={12} aria-hidden="true" />
                  <span>Brick Realism</span>
                </div>
                <div className="mock-toggles">
                  <label className="mock-checkbox">
                    <input
                      type="checkbox"
                      checked={studLogos}
                      onChange={(e) => setStudLogos(e.target.checked)}
                    />
                    <span>Molded stud logos</span>
                  </label>
                  <label className="mock-checkbox">
                    <input
                      type="checkbox"
                      checked={dofEnabled}
                      onChange={(e) => setDofEnabled(e.target.checked)}
                    />
                    <span>Click-to-focus depth</span>
                  </label>
                </div>
              </div>

              <div className="mock-inspector-section mock-camera-row mock-static" aria-hidden="true">
                <div className="mock-section-title">
                  <Camera size={12} />
                  <span>4K Export · 16-bit PNG</span>
                </div>
              </div>

              <div className="mock-inspector-footer mock-static" aria-hidden="true">
                <span className="mock-btn-secondary">
                  <ListPlus size={12} />
                  Queue
                </span>
                <span className="mock-btn-primary">
                  <Play size={12} />
                  Render Now
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
