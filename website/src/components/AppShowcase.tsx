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
 * Stylized isometric brick model SVG that responds smoothly to the visitor's live lighting,
 * depth-of-field, stud logo, and backdrop controls inside the hero showcase.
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
      shadow: "rgba(9, 13, 22, 0.42)",
      rim: "rgba(255, 255, 255, 0.35)",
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
      shadow: "rgba(38, 17, 7, 0.48)",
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
      shadow: "rgba(0, 0, 0, 0.68)",
      rim: "rgba(116, 212, 255, 0.85)",
      glow: "rgba(72, 184, 255, 0.25)",
    },
  };

  const p = palettes[lighting];

  return (
    <svg
      viewBox="0 0 420 260"
      className="mock-brick-svg"
      role="img"
      aria-label="Interactive brick model preview responding to Studio Booth lighting settings"
    >
      <defs>
        <radialGradient id="stageGlow" cx="50%" cy="46%" r="54%">
          <stop offset="0%" stopColor={p.glow} />
          <stop offset="100%" stopColor="rgba(0,0,0,0)" />
        </radialGradient>
        <filter id="softBlur" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
      </defs>

      <ellipse cx="210" cy="140" rx="165" ry="92" fill="url(#stageGlow)" />

      {/* Ground contact shadow */}
      <ellipse
        cx={lighting === "warm_dawn" ? 196 : 212}
        cy="206"
        rx="126"
        ry="30"
        fill={p.shadow}
        filter="url(#softBlur)"
      />

      {/* Background wing module (slightly softened when DoF is active) */}
      <g style={dofEnabled ? { filter: "url(#softBlur)", opacity: 0.9 } : undefined}>
        <polygon points="102,138 176,102 246,134 172,170" fill={p.topWhite} stroke={p.rim} strokeWidth="0.9" />
        <polygon points="102,138 172,170 172,194 102,162" fill={p.leftWhite} />
        <polygon points="172,170 246,134 246,158 172,194" fill={p.rightWhite} />
        {/* Studs on rear plate */}
        {[
          [144, 128],
          [174, 114],
          [176, 143],
          [206, 129],
        ].map(([cx, cy], idx) => (
          <g key={idx}>
            <ellipse cx={cx} cy={cy + 4} rx="10" ry="5.5" fill={p.rightWhite} />
            <ellipse cx={cx} cy={cy} rx="10" ry="5.5" fill={p.topWhite} stroke={p.rim} strokeWidth="0.8" />
          </g>
        ))}
      </g>

      {/* Main blue fuselage brick */}
      <g>
        <polygon points="154,126 244,82 326,120 236,164" fill={p.topBlue} stroke={p.rim} strokeWidth="1" />
        <polygon points="154,126 236,164 236,204 154,166" fill={p.leftBlue} />
        <polygon points="236,164 326,120 326,160 236,204" fill={p.rightBlue} />

        {/* Molded studs */}
        {[
          [206, 114],
          [242, 97],
          [242, 132],
          [278, 115],
        ].map(([cx, cy], idx) => (
          <g key={idx}>
            <path
              d={`M ${cx - 11} ${cy} L ${cx - 11} ${cy + 7} A 11 6 0 0 0 ${cx + 11} ${cy + 7} L ${cx + 11} ${cy} Z`}
              fill={p.leftBlue}
            />
            <ellipse cx={cx} cy={cy} rx="11" ry="6" fill={p.topBlue} stroke={p.rim} strokeWidth="0.9" />
            {studLogos && (
              <ellipse
                cx={cx}
                cy={cy}
                rx="4.8"
                ry="2.3"
                fill="none"
                stroke="rgba(255,255,255,0.42)"
                strokeWidth="0.7"
              />
            )}
          </g>
        ))}
      </g>

      {/* Hero yellow cockpit canopy block (in sharp focus) */}
      <g>
        <polygon points="196,86 246,62 292,84 242,108" fill={p.topYellow} stroke={p.rim} strokeWidth="1" />
        <polygon points="196,86 242,108 242,136 196,114" fill={p.leftYellow} />
        <polygon points="242,108 292,84 292,112 242,136" fill={p.rightYellow} />
        {/* Canopy glass highlight */}
        <polygon
          points="206,96 236,110 236,126 206,112"
          fill="rgba(255,255,255,0.28)"
          stroke="rgba(255,255,255,0.48)"
          strokeWidth="0.8"
        />
        {[
          [232, 82],
          [256, 71],
        ].map(([cx, cy], idx) => (
          <g key={idx}>
            <path
              d={`M ${cx - 9} ${cy} L ${cx - 9} ${cy + 6} A 9 4.8 0 0 0 ${cx + 9} ${cy + 6} L ${cx + 9} ${cy} Z`}
              fill={p.leftYellow}
            />
            <ellipse cx={cx} cy={cy} rx="9" ry="4.8" fill={p.topYellow} stroke={p.rim} strokeWidth="0.8" />
            {studLogos && (
              <ellipse
                cx={cx}
                cy={cy}
                rx="3.8"
                ry="1.8"
                fill="none"
                stroke="rgba(120, 72, 0, 0.38)"
                strokeWidth="0.7"
              />
            )}
          </g>
        ))}
      </g>

      {/* Focus reticle when Depth of Field is active */}
      {dofEnabled && (
        <g aria-hidden="true">
          <circle cx="244" cy="96" r="16" fill="none" stroke="#3eaee6" strokeWidth="1.8" />
          <circle cx="244" cy="96" r="22" fill="none" stroke="rgba(62, 174, 230, 0.35)" strokeWidth="4" />
          <line x1="244" y1="74" x2="244" y2="82" stroke="#3eaee6" strokeWidth="1.5" />
          <line x1="244" y1="110" x2="244" y2="118" stroke="#3eaee6" strokeWidth="1.5" />
          <line x1="222" y1="96" x2="230" y2="96" stroke="#3eaee6" strokeWidth="1.5" />
          <line x1="258" y1="96" x2="266" y2="96" stroke="#3eaee6" strokeWidth="1.5" />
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
