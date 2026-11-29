import React, { useState } from "react";
import {
  Bookmark,
  Camera,
  ChevronDown,
  ChevronRight,
  Crosshair,
  FolderOpen,
  Image as ImageIcon,
  ListPlus,
  Play,
  Save,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import {
  QUALITY_SAMPLE_MAP,
  convertLxfmlCameraToOrbit,
  useBoothStore,
} from "../../store/useBoothStore";
import type { Stage } from "../../types";

interface StageInspectorProps {
  onStageChanged: (interactive: boolean) => void;
  onPickCustomHdri: () => void;
  onPickOutputDir: () => void;
  onRenderNow: () => void;
  onAddToQueue: () => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
}

const RESOLUTION_PRESETS = [
  { label: "1080p", w: 1920, h: 1080 },
  { label: "4K", w: 3840, h: 2160 },
  { label: "1:1", w: 2048, h: 2048 },
];

const BACKDROP_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: "Studio Light", hex: "#eaedf2" },
  { name: "Pure White", hex: "#ffffff" },
  { name: "Warm Paper", hex: "#f4f0e8" },
  { name: "Dark Slate", hex: "#252932" },
  { name: "Obsidian", hex: "#121419" },
];

function lightingSwatchGradient(id: string, source: string): string {
  if (source === "studio") {
    return "linear-gradient(135deg, #68c3f5 0%, #2b5a8a 55%, #1d2635 100%)";
  }
  switch (id) {
    case "studio_softbox":
      return "linear-gradient(135deg, #f4f7fb 0%, #c6d4e6 55%, #697a91 100%)";
    case "warm_dawn":
      return "linear-gradient(135deg, #ffd18a 0%, #e88e5a 50%, #3b4466 100%)";
    case "outdoor_piazza":
      return "linear-gradient(135deg, #8fd5ff 0%, #d9ecfa 55%, #b9b1a2 100%)";
    case "dramatic_rim":
      return "linear-gradient(135deg, #4ec6ff 0%, #1c2432 42%, #0e1118 100%)";
    default:
      return "linear-gradient(135deg, #7bcaf4 0%, #2f3e52 100%)";
  }
}

function rgbToHex(rgb: [number, number, number]): string {
  const c = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, "0");
  return `#${c(rgb[0])}${c(rgb[1])}${c(rgb[2])}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return [0.92, 0.93, 0.95];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

function sliderFillStyle(value: number, min: number, max: number): React.CSSProperties {
  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(0.0001, max - min)) * 100));
  return {
    background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${pct}%, var(--slider-track) ${pct}%, var(--slider-track) 100%)`,
  };
}

const StudioSwitch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
}> = ({ checked, onChange, ariaLabel }) => (
  <span className={`studio-switch ${checked ? "checked" : ""}`}>
    <input
      type="checkbox"
      checked={checked}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.checked)}
    />
    <span className="studio-switch-thumb" />
  </span>
);

export const StageInspector: React.FC<StageInspectorProps> = ({
  onStageChanged,
  onPickCustomHdri,
  onPickOutputDir,
  onRenderNow,
  onAddToQueue,
  onSavePreset,
  onDeletePreset,
}) => {
  const model = useBoothStore((s) => s.model);
  const stage = useBoothStore((s) => s.stage);
  const setStage = useBoothStore((s) => s.setStage);
  const applyStagePreset = useBoothStore((s) => s.applyStagePreset);
  const lightingEnvs = useBoothStore((s) => s.lightingEnvironments);
  const presets = useBoothStore((s) => s.presets);
  const dofPickMode = useBoothStore((s) => s.dofPickMode);
  const setDofPickMode = useBoothStore((s) => s.setDofPickMode);
  const dofReticle = useBoothStore((s) => s.dofReticle);
  const queue = useBoothStore((s) => s.queue);

  const [activeTab, setActiveTab] = useState<"stage" | "presets">("stage");
  const [openSections, setOpenSections] = useState({
    camera: true,
    lighting: true,
    floor: true,
    realism: true,
    output: true,
  });
  const [presetName, setPresetName] = useState("");

  const toggleSection = (key: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const updateAndPreview = (updater: (prev: Stage) => Stage, interactive = false) => {
    setStage(updater);
    onStageChanged(interactive);
  };

  const builtinEnvs = lightingEnvs.filter((e) => e.source === "builtin");
  const studioEnvs = lightingEnvs.filter((e) => e.source === "studio");
  const canRender = Boolean(model) && queue.active_job_id === null;
  const currentBackdropHex = rgbToHex(stage.background.color).toLowerCase();

  return (
    <aside className="inspector">
      {/* Studio Underlined Inspector Tabs */}
      <div className="inspector-topbar">
        <div className="inspector-tabs">
          <button
            className={`inspector-tab ${activeTab === "stage" ? "active" : ""}`}
            onClick={() => setActiveTab("stage")}
          >
            Stage Inspector
          </button>
          <button
            className={`inspector-tab ${activeTab === "presets" ? "active" : ""}`}
            onClick={() => setActiveTab("presets")}
          >
            Presets
            {presets.length > 0 && (
              <span className="tabular" style={{ fontSize: 10, color: "var(--text-muted)" }}>
                ({presets.length})
              </span>
            )}
          </button>
        </div>
      </div>

      {activeTab === "presets" ? (
        <div className="inspector-scroll">
          <div className="inspector-section">
            <div className="section-body" style={{ paddingTop: 12 }}>
              <div className="field-row">
                <span className="field-label">Save current stage setup</span>
                <div className="field-inline">
                  <input
                    type="text"
                    placeholder="e.g. Clean White Softbox"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <button
                    className="btn btn-primary"
                    disabled={!presetName.trim()}
                    onClick={() => {
                      onSavePreset(presetName.trim());
                      setPresetName("");
                    }}
                  >
                    <Save size={12} />
                    Save
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="inspector-section" style={{ borderBottom: "none" }}>
            <div className="section-body" style={{ paddingTop: 12 }}>
              <div className="field-label">
                <span>Saved Stage Presets</span>
                <span className="tabular">{presets.length}</span>
              </div>
              {presets.length === 0 ? (
                <div
                  style={{
                    padding: "18px 12px",
                    textAlign: "center",
                    color: "var(--text-muted)",
                    background: "var(--bg-input)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "var(--radius-sm)",
                    fontSize: 12,
                  }}
                >
                  Save your favorite lighting, backdrop, and material combinations here for instant
                  reuse across models.
                </div>
              ) : (
                presets.map((p) => (
                  <div
                    key={p.id}
                    className="field-inline"
                    style={{
                      padding: "8px 10px",
                      borderRadius: "var(--radius-sm)",
                      background: "var(--bg-input)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <button
                      className="btn btn-ghost"
                      style={{
                        flex: 1,
                        justifyContent: "flex-start",
                        height: 24,
                        padding: "0 4px",
                        color: "var(--text-primary)",
                      }}
                      onClick={() => {
                        applyStagePreset(p);
                        onStageChanged(false);
                        setActiveTab("stage");
                      }}
                    >
                      <Bookmark size={12} color="var(--accent)" />
                      <span>{p.name}</span>
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      title="Delete preset"
                      onClick={() => onDeletePreset(p.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="inspector-scroll">
          {/* Camera & Framing */}
          <div className="inspector-section">
            <button className="section-header" onClick={() => toggleSection("camera")}>
              <span className="section-title">
                <Camera size={14} className="section-icon" />
                Camera &amp; Depth of Field
              </span>
              {openSections.camera ? (
                <ChevronDown size={14} className="section-chevron" />
              ) : (
                <ChevronRight size={14} className="section-chevron" />
              )}
            </button>
            {openSections.camera && (
              <div className="section-body">
                <div className="field-row">
                  <span className="field-label">Camera angle</span>
                  <select
                    value={stage.camera.preset_id}
                    disabled={!model}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!model) return;
                      if (val === "auto") {
                        updateAndPreview((prev) => ({
                          ...prev,
                          camera: {
                            ...prev.camera,
                            preset_id: "auto",
                            auto_fit: false,
                            ...(model.autoCamera ?? {}),
                          },
                        }));
                      } else {
                        const cam = model.cameras.find((c) => c.id === val);
                        if (cam) {
                          const mapped = convertLxfmlCameraToOrbit(cam, model.rootOffset);
                          updateAndPreview((prev) => ({
                            ...prev,
                            camera: { ...prev.camera, ...mapped },
                          }));
                        }
                      }
                    }}
                  >
                    <option value="auto">Auto 3/4 Fit</option>
                    {model?.cameras.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({Math.round(c.field_of_view)}° FOV)
                      </option>
                    ))}
                    {stage.camera.preset_id === "custom" && (
                      <option value="custom">Custom Orbit</option>
                    )}
                  </select>
                </div>

                <div className="field-row">
                  <div className="field-label">
                    <span>Focal length</span>
                    <span className="field-value tabular">{stage.camera.focal_length_mm} mm</span>
                  </div>
                  <div className="segmented">
                    {[24, 35, 50, 85].map((mm) => (
                      <button
                        key={mm}
                        className={Math.round(stage.camera.focal_length_mm) === mm ? "active" : ""}
                        onClick={() =>
                          updateAndPreview((prev) => ({
                            ...prev,
                            camera: { ...prev.camera, focal_length_mm: mm },
                          }))
                        }
                      >
                        {mm}mm
                      </button>
                    ))}
                  </div>
                </div>

                <div className="toggle-grid">
                  <label className={`toggle-chip ${stage.camera.orthographic ? "active" : ""}`}>
                    <span>Orthographic</span>
                    <StudioSwitch
                      checked={stage.camera.orthographic}
                      ariaLabel="Orthographic camera"
                      onChange={(checked) =>
                        updateAndPreview((prev) => ({
                          ...prev,
                          camera: { ...prev.camera, orthographic: checked },
                        }))
                      }
                    />
                  </label>
                  <label className={`toggle-chip ${stage.camera.dof_enabled ? "active" : ""}`}>
                    <span>Depth of Field</span>
                    <StudioSwitch
                      checked={stage.camera.dof_enabled}
                      ariaLabel="Depth of Field"
                      onChange={(checked) =>
                        updateAndPreview((prev) => ({
                          ...prev,
                          camera: { ...prev.camera, dof_enabled: checked },
                        }))
                      }
                    />
                  </label>
                </div>

                {stage.camera.dof_enabled && (
                  <>
                    <div className="field-row">
                      <div className="field-label">
                        <span>Aperture</span>
                        <span className="field-value tabular">
                          f/{stage.camera.aperture_fstop.toFixed(1)}
                        </span>
                      </div>
                      <input
                        className="studio-slider"
                        type="range"
                        min={1.4}
                        max={16}
                        step={0.2}
                        value={stage.camera.aperture_fstop}
                        style={sliderFillStyle(stage.camera.aperture_fstop, 1.4, 16)}
                        onChange={(e) =>
                          updateAndPreview(
                            (prev) => ({
                              ...prev,
                              camera: {
                                ...prev.camera,
                                aperture_fstop: parseFloat(e.target.value),
                              },
                            }),
                            true
                          )
                        }
                        onPointerUp={() => onStageChanged(false)}
                      />
                    </div>
                    <div className="field-inline">
                      <span
                        className="tabular"
                        style={{ fontSize: 11, color: "var(--text-secondary)" }}
                      >
                        Focus: {stage.camera.focus_distance.toFixed(3)} m
                        {dofReticle ? ` (${dofReticle.partName.split("_")[0]})` : ""}
                      </span>
                      <button
                        className={`btn btn-sm ${dofPickMode ? "btn-primary" : ""}`}
                        onClick={() => setDofPickMode(!dofPickMode)}
                      >
                        <Crosshair size={11} />
                        {dofPickMode ? "Picking..." : "Pick Brick"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Lighting Environment */}
          <div className="inspector-section">
            <button className="section-header" onClick={() => toggleSection("lighting")}>
              <span className="section-title">
                <Sun size={14} className="section-icon" />
                Lighting &amp; Environment
              </span>
              {openSections.lighting ? (
                <ChevronDown size={14} className="section-chevron" />
              ) : (
                <ChevronRight size={14} className="section-chevron" />
              )}
            </button>
            {openSections.lighting && (
              <div className="section-body">
                <div className="preset-grid">
                  {builtinEnvs.map((env) => (
                    <button
                      key={env.id}
                      className={`lighting-card ${
                        stage.lighting.preset_id === env.id && !stage.lighting.hdri_path
                          ? "active"
                          : ""
                      }`}
                      onClick={() =>
                        updateAndPreview((prev) => ({
                          ...prev,
                          lighting: { ...prev.lighting, preset_id: env.id, hdri_path: null },
                        }))
                      }
                    >
                      <span
                        className="lighting-swatch"
                        style={{ background: lightingSwatchGradient(env.id, env.source) }}
                        aria-hidden="true"
                      />
                      <span className="lighting-card-text">
                        <span className="lighting-card-name">{env.name}</span>
                        <small>Built-in</small>
                      </span>
                    </button>
                  ))}
                </div>

                {studioEnvs.length > 0 && (
                  <div className="field-row">
                    <span className="field-label">From BrickLink Studio (local)</span>
                    <div className="preset-grid">
                      {studioEnvs.map((env) => (
                        <button
                          key={env.id}
                          className={`lighting-card ${
                            stage.lighting.hdri_path === env.hdri_path ? "active" : ""
                          }`}
                          onClick={() =>
                            updateAndPreview((prev) => ({
                              ...prev,
                              lighting: {
                                ...prev.lighting,
                                preset_id: env.id,
                                hdri_path: env.hdri_path,
                              },
                            }))
                          }
                        >
                          <span
                            className="lighting-swatch"
                            style={{ background: lightingSwatchGradient(env.id, env.source) }}
                            aria-hidden="true"
                          />
                          <span className="lighting-card-text">
                            <span className="lighting-card-name">{env.name}</span>
                            <small>Studio HDR</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <button className="btn" onClick={onPickCustomHdri}>
                  <FolderOpen size={13} />
                  {stage.lighting.preset_id === "custom" && stage.lighting.hdri_path
                    ? `HDRI: ${stage.lighting.hdri_path.split(/[\\/]/).pop()}`
                    : "Load Custom .hdr / .exr..."}
                </button>

                <div className="field-row">
                  <div className="field-label">
                    <span>Environment rotation</span>
                    <span className="field-value tabular">
                      {Math.round(stage.lighting.rotation_deg)}°
                    </span>
                  </div>
                  <input
                    className="studio-slider"
                    type="range"
                    min={0}
                    max={360}
                    step={1}
                    value={stage.lighting.rotation_deg}
                    style={sliderFillStyle(stage.lighting.rotation_deg, 0, 360)}
                    onChange={(e) =>
                      updateAndPreview(
                        (prev) => ({
                          ...prev,
                          lighting: { ...prev.lighting, rotation_deg: parseFloat(e.target.value) },
                        }),
                        true
                      )
                    }
                    onPointerUp={() => onStageChanged(false)}
                  />
                </div>

                <div className="field-row">
                  <div className="field-label">
                    <span>Exposure / intensity</span>
                    <span className="field-value tabular">
                      {stage.lighting.exposure.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    className="studio-slider"
                    type="range"
                    min={0.2}
                    max={3.0}
                    step={0.05}
                    value={stage.lighting.exposure}
                    style={sliderFillStyle(stage.lighting.exposure, 0.2, 3.0)}
                    onChange={(e) =>
                      updateAndPreview(
                        (prev) => ({
                          ...prev,
                          lighting: { ...prev.lighting, exposure: parseFloat(e.target.value) },
                        }),
                        true
                      )
                    }
                    onPointerUp={() => onStageChanged(false)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Floor & Background */}
          <div className="inspector-section">
            <button className="section-header" onClick={() => toggleSection("floor")}>
              <span className="section-title">
                <ImageIcon size={14} className="section-icon" />
                Floor &amp; Backdrop
              </span>
              {openSections.floor ? (
                <ChevronDown size={14} className="section-chevron" />
              ) : (
                <ChevronRight size={14} className="section-chevron" />
              )}
            </button>
            {openSections.floor && (
              <div className="section-body">
                <div className="segmented">
                  {(
                    [
                      ["transparent", "Transparent"],
                      ["solid", "Solid"],
                      ["seamless", "Infinity Curve"],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      className={stage.background.mode === mode ? "active" : ""}
                      onClick={() =>
                        updateAndPreview((prev) => ({
                          ...prev,
                          background: { ...prev.background, mode },
                        }))
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {stage.background.mode !== "transparent" && (
                  <div className="field-inline">
                    <span style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                      Backdrop color
                    </span>
                    <div className="swatch-row">
                      {BACKDROP_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          className={`color-chip ${
                            currentBackdropHex === sw.hex ? "active" : ""
                          }`}
                          style={{ background: sw.hex }}
                          title={sw.name}
                          onClick={() =>
                            updateAndPreview((prev) => ({
                              ...prev,
                              background: { ...prev.background, color: hexToRgb(sw.hex) },
                            }))
                          }
                        />
                      ))}
                      <input
                        className="color-picker-native"
                        type="color"
                        title="Custom backdrop color"
                        value={currentBackdropHex}
                        onChange={(e) =>
                          updateAndPreview((prev) => ({
                            ...prev,
                            background: { ...prev.background, color: hexToRgb(e.target.value) },
                          }))
                        }
                      />
                    </div>
                  </div>
                )}

                <label className="studio-toggle-row">
                  <span className="toggle-caption">Floor shadow catcher</span>
                  <StudioSwitch
                    checked={stage.background.shadow_catcher}
                    ariaLabel="Floor shadow catcher"
                    onChange={(checked) =>
                      updateAndPreview((prev) => ({
                        ...prev,
                        background: { ...prev.background, shadow_catcher: checked },
                      }))
                    }
                  />
                </label>

                <div className="field-row">
                  <div className="field-label">
                    <span>Floor roughness</span>
                    <span className="field-value tabular">
                      {stage.background.floor_roughness.toFixed(2)}
                    </span>
                  </div>
                  <input
                    className="studio-slider"
                    type="range"
                    min={0.05}
                    max={0.95}
                    step={0.05}
                    value={stage.background.floor_roughness}
                    style={sliderFillStyle(stage.background.floor_roughness, 0.05, 0.95)}
                    onChange={(e) =>
                      updateAndPreview(
                        (prev) => ({
                          ...prev,
                          background: {
                            ...prev.background,
                            floor_roughness: parseFloat(e.target.value),
                          },
                        }),
                        true
                      )
                    }
                    onPointerUp={() => onStageChanged(false)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Brick Realism */}
          <div className="inspector-section">
            <button className="section-header" onClick={() => toggleSection("realism")}>
              <span className="section-title">
                <Sparkles size={14} className="section-icon" />
                Brick Material &amp; Realism
              </span>
              {openSections.realism ? (
                <ChevronDown size={14} className="section-chevron" />
              ) : (
                <ChevronRight size={14} className="section-chevron" />
              )}
            </button>
            {openSections.realism && (
              <div className="section-body">
                <div className="toggle-grid">
                  <label className={`toggle-chip ${stage.realism.stud_logos ? "active" : ""}`}>
                    <span>Stud Logos</span>
                    <StudioSwitch
                      checked={stage.realism.stud_logos}
                      ariaLabel="Molded Stud Logos"
                      onChange={(checked) =>
                        updateAndPreview((prev) => ({
                          ...prev,
                          realism: { ...prev.realism, stud_logos: checked },
                        }))
                      }
                    />
                  </label>
                  <label className={`toggle-chip ${stage.realism.color_variation ? "active" : ""}`}>
                    <span>Color Shift</span>
                    <StudioSwitch
                      checked={stage.realism.color_variation}
                      ariaLabel="Subtle Brick Color Variation"
                      onChange={(checked) =>
                        updateAndPreview((prev) => ({
                          ...prev,
                          realism: { ...prev.realism, color_variation: checked },
                        }))
                      }
                    />
                  </label>
                </div>

                <div className="field-row">
                  <span className="field-label">Seams &amp; edge bevels</span>
                  <div className="segmented">
                    {(["none", "subtle", "realistic"] as const).map((bm) => (
                      <button
                        key={bm}
                        className={stage.realism.bevel_mode === bm ? "active" : ""}
                        onClick={() =>
                          updateAndPreview((prev) => ({
                            ...prev,
                            realism: { ...prev.realism, bevel_mode: bm },
                          }))
                        }
                      >
                        {bm[0].toUpperCase() + bm.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field-row">
                  <div className="field-label">
                    <span>Micro-scratches</span>
                    <span className="field-value tabular">
                      {Math.round(stage.realism.micro_scratches * 100)}%
                    </span>
                  </div>
                  <input
                    className="studio-slider"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={stage.realism.micro_scratches}
                    style={sliderFillStyle(stage.realism.micro_scratches, 0, 1)}
                    onChange={(e) =>
                      updateAndPreview(
                        (prev) => ({
                          ...prev,
                          realism: { ...prev.realism, micro_scratches: parseFloat(e.target.value) },
                        }),
                        true
                      )
                    }
                    onPointerUp={() => onStageChanged(false)}
                  />
                </div>

                <div className="field-row">
                  <div className="field-label">
                    <span>Fingerprints &amp; smudges</span>
                    <span className="field-value tabular">
                      {Math.round(stage.realism.fingerprints * 100)}%
                    </span>
                  </div>
                  <input
                    className="studio-slider"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={stage.realism.fingerprints}
                    style={sliderFillStyle(stage.realism.fingerprints, 0, 1)}
                    onChange={(e) =>
                      updateAndPreview(
                        (prev) => ({
                          ...prev,
                          realism: { ...prev.realism, fingerprints: parseFloat(e.target.value) },
                        }),
                        true
                      )
                    }
                    onPointerUp={() => onStageChanged(false)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Output, Quality & Compositing */}
          <div className="inspector-section" style={{ borderBottom: "none" }}>
            <button className="section-header" onClick={() => toggleSection("output")}>
              <span className="section-title">
                <Play size={14} className="section-icon" />
                Output, Quality &amp; Export
              </span>
              {openSections.output ? (
                <ChevronDown size={14} className="section-chevron" />
              ) : (
                <ChevronRight size={14} className="section-chevron" />
              )}
            </button>
            {openSections.output && (
              <div className="section-body">
                <div className="segmented">
                  {RESOLUTION_PRESETS.map((r) => (
                    <button
                      key={r.label}
                      className={
                        stage.output.width === r.w && stage.output.height === r.h ? "active" : ""
                      }
                      onClick={() =>
                        updateAndPreview((prev) => ({
                          ...prev,
                          output: { ...prev.output, width: r.w, height: r.h },
                        }))
                      }
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <div className="field-inline">
                  <input
                    type="number"
                    min={256}
                    max={8192}
                    value={stage.output.width}
                    className="tabular"
                    style={{ width: 88 }}
                    onChange={(e) => {
                      const w = Math.max(256, parseInt(e.target.value, 10) || 1920);
                      setStage((prev) => ({
                        ...prev,
                        output: {
                          ...prev.output,
                          width: w,
                          height: prev.output.lock_aspect
                            ? Math.round((w * prev.output.height) / Math.max(1, prev.output.width))
                            : prev.output.height,
                        },
                      }));
                    }}
                  />
                  <span style={{ color: "var(--text-muted)" }}>×</span>
                  <input
                    type="number"
                    min={256}
                    max={8192}
                    value={stage.output.height}
                    className="tabular"
                    style={{ width: 88 }}
                    onChange={(e) => {
                      const h = Math.max(256, parseInt(e.target.value, 10) || 1080);
                      setStage((prev) => ({
                        ...prev,
                        output: { ...prev.output, height: h },
                      }));
                    }}
                  />
                  <label className="studio-toggle-row" style={{ gap: 6, fontSize: 11 }}>
                    <span className="toggle-caption">Lock</span>
                    <StudioSwitch
                      checked={stage.output.lock_aspect}
                      ariaLabel="Lock aspect ratio"
                      onChange={(checked) =>
                        setStage((prev) => ({
                          ...prev,
                          output: { ...prev.output, lock_aspect: checked },
                        }))
                      }
                    />
                  </label>
                </div>

                <div className="field-row">
                  <div className="field-label">
                    <span>Quality</span>
                    <span className="field-value tabular">
                      {stage.output.samples} spp + OIDN
                    </span>
                  </div>
                  <div className="segmented">
                    {(["draft", "medium", "high", "ultra"] as const).map((q) => (
                      <button
                        key={q}
                        className={stage.output.quality === q ? "active" : ""}
                        onClick={() =>
                          setStage((prev) => ({
                            ...prev,
                            output: { ...prev.output, quality: q, samples: QUALITY_SAMPLE_MAP[q] },
                          }))
                        }
                      >
                        {q[0].toUpperCase() + q.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field-row">
                  <span className="field-label">Format</span>
                  <select
                    value={stage.output.format}
                    onChange={(e) =>
                      setStage((prev) => ({
                        ...prev,
                        output: {
                          ...prev.output,
                          format: e.target.value as Stage["output"]["format"],
                        },
                      }))
                    }
                  >
                    <option value="png8">PNG (8-bit, Alpha)</option>
                    <option value="png16">PNG (16-bit, Alpha)</option>
                    <option value="jpeg">JPEG (95%)</option>
                    <option value="exr_multilayer">Multi-Layer OpenEXR (16-bit Float)</option>
                  </select>
                </div>

                <label className="studio-toggle-row">
                  <span className="toggle-caption">Export Photoshop PNG layers</span>
                  <StudioSwitch
                    checked={stage.output.export_png_layers}
                    ariaLabel="Export Photoshop-ready PNG layers"
                    onChange={(checked) =>
                      setStage((prev) => ({
                        ...prev,
                        output: { ...prev.output, export_png_layers: checked },
                      }))
                    }
                  />
                </label>

                <div className="field-row">
                  <span className="field-label">Destination folder</span>
                  <button className="btn" onClick={onPickOutputDir} title={stage.output.output_dir}>
                    <FolderOpen size={13} />
                    <span
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        maxWidth: 225,
                      }}
                    >
                      {stage.output.output_dir || "Choose output folder..."}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Docked Primary Render Footer */}
      <div className="inspector-footer">
        <button className="btn" disabled={!model} onClick={onAddToQueue}>
          <ListPlus size={14} />
          Add to Queue
        </button>
        <button className="btn btn-primary" disabled={!canRender} onClick={onRenderNow}>
          <Play size={14} />
          Render Now
        </button>
      </div>
    </aside>
  );
};
