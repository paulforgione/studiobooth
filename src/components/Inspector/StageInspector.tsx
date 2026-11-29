import React, { useState } from "react";
import {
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

  return (
    <aside className="inspector">
      <div className="inspector-scroll">
        {/* Stage Presets Bar */}
        <div className="inspector-section">
          <div className="section-body" style={{ paddingTop: 10 }}>
            <div className="field-label">
              <span>Stage Presets</span>
              <span>{presets.length} saved</span>
            </div>
            <div className="field-inline">
              <select
                style={{ flex: 1 }}
                defaultValue=""
                onChange={(e) => {
                  const found = presets.find((p) => p.id === e.target.value);
                  if (found) {
                    applyStagePreset(found);
                    onStageChanged(false);
                  }
                }}
              >
                <option value="">Apply Stage Preset...</option>
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {presets.length > 0 && (
                <button
                  className="btn btn-ghost"
                  title="Delete last selected preset"
                  onClick={() => onDeletePreset(presets[presets.length - 1].id)}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
            <div className="field-inline">
              <input
                type="text"
                placeholder="Save current Stage as..."
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                style={{ flex: 1 }}
              />
              <button
                className="btn"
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

        {/* Camera & Framing */}
        <div className="inspector-section">
          <button className="section-header" onClick={() => toggleSection("camera")}>
            <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Camera size={14} color="#f59e0b" /> Camera &amp; Depth of Field
            </span>
            {openSections.camera ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          {openSections.camera && (
            <div className="section-body">
              <div className="field-row">
                <span className="field-label">Camera Selector</span>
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
                  <span>Focal Length</span>
                  <span className="tabular">{stage.camera.focal_length_mm} mm</span>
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

              <div className="field-inline">
                <label className="field-inline" style={{ cursor: "pointer", fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={stage.camera.orthographic}
                    onChange={(e) =>
                      updateAndPreview((prev) => ({
                        ...prev,
                        camera: { ...prev.camera, orthographic: e.target.checked },
                      }))
                    }
                  />
                  Orthographic
                </label>
                <label className="field-inline" style={{ cursor: "pointer", fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={stage.camera.dof_enabled}
                    onChange={(e) =>
                      updateAndPreview((prev) => ({
                        ...prev,
                        camera: { ...prev.camera, dof_enabled: e.target.checked },
                      }))
                    }
                  />
                  Depth of Field
                </label>
              </div>

              {stage.camera.dof_enabled && (
                <>
                  <div className="field-row">
                    <div className="field-label">
                      <span>Aperture</span>
                      <span className="tabular">f/{stage.camera.aperture_fstop.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={1.4}
                      max={16}
                      step={0.2}
                      value={stage.camera.aperture_fstop}
                      onChange={(e) =>
                        updateAndPreview(
                          (prev) => ({
                            ...prev,
                            camera: { ...prev.camera, aperture_fstop: parseFloat(e.target.value) },
                          }),
                          true
                        )
                      }
                      onPointerUp={() => onStageChanged(false)}
                    />
                  </div>
                  <div className="field-inline">
                    <span className="tabular" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                      Focus: {stage.camera.focus_distance.toFixed(3)} m
                      {dofReticle ? ` (${dofReticle.partName.split("_")[0]})` : ""}
                    </span>
                    <button
                      className={`btn ${dofPickMode ? "btn-primary" : ""}`}
                      onClick={() => setDofPickMode(!dofPickMode)}
                    >
                      <Crosshair size={12} />
                      Click Brick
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
            <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Sun size={14} color="#f59e0b" /> Lighting Environment
            </span>
            {openSections.lighting ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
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
                    <span style={{ fontWeight: 500, fontSize: 12 }}>{env.name}</span>
                    <small>Built-in</small>
                  </button>
                ))}
              </div>

              {studioEnvs.length > 0 && (
                <div className="field-row">
                  <span className="field-label">From BrickLink Studio (Local)</span>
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
                        <span style={{ fontWeight: 500, fontSize: 12 }}>{env.name}</span>
                        <small>Studio HDR</small>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button className="btn" onClick={onPickCustomHdri}>
                <FolderOpen size={13} />
                {stage.lighting.preset_id === "custom" && stage.lighting.hdri_path
                  ? `Custom: ${stage.lighting.hdri_path.split(/[\\/]/).pop()}`
                  : "Load Custom .hdr / .exr..."}
              </button>

              <div className="field-row">
                <div className="field-label">
                  <span>Environment Rotation</span>
                  <span className="tabular">{Math.round(stage.lighting.rotation_deg)}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={1}
                  value={stage.lighting.rotation_deg}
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
                  <span>Exposure / Intensity</span>
                  <span className="tabular">{stage.lighting.exposure.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={3.0}
                  step={0.05}
                  value={stage.lighting.exposure}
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
            <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <ImageIcon size={14} color="#f59e0b" /> Floor &amp; Background
            </span>
            {openSections.floor ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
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
                  <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    Backdrop Color
                  </span>
                  <input
                    type="color"
                    value={rgbToHex(stage.background.color)}
                    onChange={(e) =>
                      updateAndPreview((prev) => ({
                        ...prev,
                        background: { ...prev.background, color: hexToRgb(e.target.value) },
                      }))
                    }
                  />
                </div>
              )}

              <div className="field-inline">
                <label className="field-inline" style={{ cursor: "pointer", fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={stage.background.shadow_catcher}
                    onChange={(e) =>
                      updateAndPreview((prev) => ({
                        ...prev,
                        background: { ...prev.background, shadow_catcher: e.target.checked },
                      }))
                    }
                  />
                  Floor Shadow Catcher
                </label>
              </div>

              <div className="field-row">
                <div className="field-label">
                  <span>Floor Roughness</span>
                  <span className="tabular">{stage.background.floor_roughness.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.95}
                  step={0.05}
                  value={stage.background.floor_roughness}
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
            <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Sparkles size={14} color="#f59e0b" /> Brick Material &amp; Realism
            </span>
            {openSections.realism ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          {openSections.realism && (
            <div className="section-body">
              <div className="field-inline">
                <label className="field-inline" style={{ cursor: "pointer", fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={stage.realism.stud_logos}
                    onChange={(e) =>
                      updateAndPreview((prev) => ({
                        ...prev,
                        realism: { ...prev.realism, stud_logos: e.target.checked },
                      }))
                    }
                  />
                  Molded Stud Logos
                </label>
                <label className="field-inline" style={{ cursor: "pointer", fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={stage.realism.color_variation}
                    onChange={(e) =>
                      updateAndPreview((prev) => ({
                        ...prev,
                        realism: { ...prev.realism, color_variation: e.target.checked },
                      }))
                    }
                  />
                  Color Variation
                </label>
              </div>

              <div className="field-row">
                <span className="field-label">Seams &amp; Edge Bevels</span>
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
                  <span>Micro-Scratches</span>
                  <span className="tabular">{Math.round(stage.realism.micro_scratches * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={stage.realism.micro_scratches}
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
                  <span>Fingerprints &amp; Smudges</span>
                  <span className="tabular">{Math.round(stage.realism.fingerprints * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={stage.realism.fingerprints}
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
        <div className="inspector-section">
          <button className="section-header" onClick={() => toggleSection("output")}>
            <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Play size={14} color="#f59e0b" /> Output, Quality &amp; Compositing
            </span>
            {openSections.output ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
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
                  style={{ width: 92 }}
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
                  style={{ width: 92 }}
                  onChange={(e) => {
                    const h = Math.max(256, parseInt(e.target.value, 10) || 1080);
                    setStage((prev) => ({
                      ...prev,
                      output: { ...prev.output, height: h },
                    }));
                  }}
                />
                <label className="field-inline" style={{ fontSize: 11, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={stage.output.lock_aspect}
                    onChange={(e) =>
                      setStage((prev) => ({
                        ...prev,
                        output: { ...prev.output, lock_aspect: e.target.checked },
                      }))
                    }
                  />
                  Lock
                </label>
              </div>

              <div className="field-row">
                <div className="field-label">
                  <span>Quality</span>
                  <span className="tabular">{stage.output.samples} samples + OIDN</span>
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

              <label className="field-inline" style={{ cursor: "pointer", fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={stage.output.export_png_layers}
                  onChange={(e) =>
                    setStage((prev) => ({
                      ...prev,
                      output: { ...prev.output, export_png_layers: e.target.checked },
                    }))
                  }
                />
                Also export Photoshop-ready PNG layers
              </label>

              <div className="field-row">
                <span className="field-label">Destination Folder</span>
                <button className="btn" onClick={onPickOutputDir} title={stage.output.output_dir}>
                  <FolderOpen size={13} />
                  <span
                    style={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      maxWidth: 230,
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

      {/* Primary Action Footer */}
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
