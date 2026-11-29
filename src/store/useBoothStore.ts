import { create } from "zustand";
import type {
  AppSettings,
  BlenderInfo,
  ComputeDeviceInfo,
  DiscoveredStudioPaths,
  LightingEnvironmentItem,
  LoadedModelState,
  PreviewFrameEvent,
  RenderHistoryItem,
  RenderQueueState,
  Stage,
  StagePreset,
  StudioCamera,
  WorkerProgressEvent,
} from "../types";

export const QUALITY_SAMPLE_MAP: Record<Stage["output"]["quality"], number> = {
  draft: 32,
  medium: 128,
  high: 256,
  ultra: 512,
};

export function convertLxfmlCameraToOrbit(
  cam: StudioCamera,
  rootOffset: [number, number, number]
): Partial<Stage["camera"]> {
  const m = cam.transformation;
  if (m.length !== 12) return {};
  const tx = m[9] * 0.01 + rootOffset[0];
  const ty = -m[11] * 0.01 + rootOffset[1];
  const tz = m[10] * 0.01 + rootOffset[2];

  let bx = m[6];
  let by = -m[8];
  let bz = m[7];
  const len = Math.hypot(bx, by, bz) || 1;
  bx /= len;
  by /= len;
  bz /= len;

  const dist = Math.max(0.05, cam.distance_cm * 0.01);
  const target: [number, number, number] = [tx - bx * dist, ty - by * dist, tz - bz * dist];
  const azimuth_deg = (Math.atan2(by, bx) * 180) / Math.PI;
  const elevation_deg = (Math.asin(Math.max(-0.999, Math.min(0.999, bz))) * 180) / Math.PI;
  const fovRad = (Math.max(5, Math.min(120, cam.field_of_view)) * Math.PI) / 180;
  const focal_length_mm = Math.max(14, Math.min(200, Math.round((12 / Math.tan(fovRad / 2)) * 10) / 10));

  return {
    preset_id: cam.id,
    auto_fit: false,
    target,
    distance: dist,
    azimuth_deg,
    elevation_deg,
    focal_length_mm,
    orthographic: cam.orthographic,
  };
}

export type ViewportViewMode = "live" | "history" | "compare";

export interface BoothStore {
  initialized: boolean;
  settings: AppSettings | null;
  discovered: DiscoveredStudioPaths | null;
  blender: BlenderInfo | null;
  computeDevices: ComputeDeviceInfo[];
  activeComputeLabel: string;
  lightingEnvironments: LightingEnvironmentItem[];
  presets: StagePreset[];
  queue: RenderQueueState;
  history: RenderHistoryItem[];

  model: LoadedModelState | null;
  loadingModel: boolean;
  modelExternallyModified: boolean;
  stage: Stage;

  previewFrame: PreviewFrameEvent | null;
  fallbackThumbnailUrl: string | null;
  wireframeSegments: Float32Array | null;
  progress: WorkerProgressEvent | null;
  downloadStatus: { target: string; phase: string; percent: number | null } | null;
  errorMessage: string | null;

  dofPickMode: boolean;
  dofReticle: { u: number; v: number; partName: string; distance: number } | null;

  viewMode: ViewportViewMode;
  selectedHistoryId: string | null;
  compareAId: string | null;
  compareBId: string | null;

  queueDrawerOpen: boolean;
  settingsOpen: boolean;

  setBootstrap: (data: {
    settings: AppSettings;
    discovered: DiscoveredStudioPaths;
    blender: BlenderInfo | null;
    lighting_environments: LightingEnvironmentItem[];
    queue: RenderQueueState;
    presets: StagePreset[];
    history: RenderHistoryItem[];
    default_stage: Stage;
  }) => void;
  setStage: (updater: (prev: Stage) => Stage) => void;
  applyStagePreset: (preset: StagePreset) => void;
  setModelLoaded: (model: LoadedModelState, thumbnailUrl: string | null, computeLabel: string) => void;
  setLoadingModel: (loading: boolean) => void;
  setModelExternallyModified: (changed: boolean) => void;
  setPreviewFrame: (frame: PreviewFrameEvent) => void;
  setWireframeSegments: (segments: Float32Array | null) => void;
  setProgress: (progress: WorkerProgressEvent | null) => void;
  setQueue: (queue: RenderQueueState) => void;
  setHistory: (history: RenderHistoryItem[]) => void;
  setPresets: (presets: StagePreset[]) => void;
  setSettings: (settings: AppSettings) => void;
  setBlender: (blender: BlenderInfo | null) => void;
  setDiscovered: (discovered: DiscoveredStudioPaths) => void;
  setComputeDevices: (devices: ComputeDeviceInfo[]) => void;
  setDownloadStatus: (status: BoothStore["downloadStatus"]) => void;
  setError: (msg: string | null) => void;
  setDofPickMode: (active: boolean) => void;
  setDofReticle: (reticle: BoothStore["dofReticle"]) => void;
  setViewMode: (mode: ViewportViewMode) => void;
  selectHistoryItem: (id: string) => void;
  toggleCompareItem: (id: string) => void;
  setQueueDrawerOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
}

const DEFAULT_STAGE: Stage = {
  camera: {
    preset_id: "auto",
    auto_fit: true,
    target: [0, 0, 0.05],
    distance: 0.45,
    azimuth_deg: -52,
    elevation_deg: 24,
    focal_length_mm: 50,
    orthographic: false,
    dof_enabled: false,
    focus_distance: 0.45,
    aperture_fstop: 4.0,
  },
  lighting: {
    preset_id: "studio_softbox",
    hdri_path: null,
    rotation_deg: 0,
    exposure: 1.0,
  },
  background: {
    mode: "seamless",
    color: [0.92, 0.93, 0.95],
    shadow_catcher: true,
    floor_roughness: 0.35,
  },
  realism: {
    stud_logos: true,
    bevel_mode: "subtle",
    micro_scratches: 0.25,
    fingerprints: 0.15,
    color_variation: true,
  },
  output: {
    width: 1920,
    height: 1080,
    lock_aspect: true,
    quality: "medium",
    samples: 128,
    format: "png8",
    export_png_layers: false,
    output_dir: "",
  },
};

export const useBoothStore = create<BoothStore>((set) => ({
  initialized: false,
  settings: null,
  discovered: null,
  blender: null,
  computeDevices: [],
  activeComputeLabel: "Detecting GPU...",
  lightingEnvironments: [],
  presets: [],
  queue: { paused: false, active_job_id: null, jobs: [] },
  history: [],

  model: null,
  loadingModel: false,
  modelExternallyModified: false,
  stage: DEFAULT_STAGE,

  previewFrame: null,
  fallbackThumbnailUrl: null,
  wireframeSegments: null,
  progress: null,
  downloadStatus: null,
  errorMessage: null,

  dofPickMode: false,
  dofReticle: null,

  viewMode: "live",
  selectedHistoryId: null,
  compareAId: null,
  compareBId: null,

  queueDrawerOpen: false,
  settingsOpen: false,

  setBootstrap: (data) =>
    set({
      initialized: true,
      settings: data.settings,
      discovered: data.discovered,
      blender: data.blender,
      lightingEnvironments: data.lighting_environments,
      queue: data.queue,
      presets: data.presets,
      history: data.history,
      stage: data.default_stage,
    }),

  setStage: (updater) => set((s) => ({ stage: updater(s.stage) })),

  applyStagePreset: (preset) =>
    set((s) => ({
      stage: {
        ...s.stage,
        lighting: { ...preset.lighting },
        background: { ...preset.background },
        realism: { ...preset.realism },
        output: { ...preset.output, output_dir: s.stage.output.output_dir || preset.output.output_dir },
      },
    })),

  setModelLoaded: (model, thumbnailUrl, computeLabel) =>
    set((s) => ({
      model,
      loadingModel: false,
      modelExternallyModified: false,
      fallbackThumbnailUrl: thumbnailUrl,
      previewFrame: null,
      activeComputeLabel: computeLabel,
      viewMode: "live",
      dofReticle: null,
      stage: {
        ...s.stage,
        camera: {
          ...s.stage.camera,
          preset_id: "auto",
          auto_fit: false,
          ...(model.autoCamera ?? {}),
          focus_distance: model.autoCamera?.distance ?? s.stage.camera.distance,
        },
      },
    })),

  setLoadingModel: (loading) => set({ loadingModel: loading }),
  setModelExternallyModified: (changed) => set({ modelExternallyModified: changed }),
  setPreviewFrame: (frame) =>
    set((s) => ({
      previewFrame: frame,
      // Clear progress bar automatically once a settled preview finishes (unless queue is running)
      progress:
        frame.tier === "settled" && s.queue.active_job_id === null ? null : s.progress,
    })),
  setWireframeSegments: (wireframeSegments) => set({ wireframeSegments }),
  setProgress: (progress) => set({ progress }),
  setQueue: (queue) => set({ queue }),
  setHistory: (history) => set({ history }),
  setPresets: (presets) => set({ presets }),
  setSettings: (settings) => set({ settings }),
  setBlender: (blender) => set({ blender }),
  setDiscovered: (discovered) => set({ discovered }),
  setComputeDevices: (devices) => set({ computeDevices: devices }),
  setDownloadStatus: (downloadStatus) => set({ downloadStatus }),
  setError: (errorMessage) => set({ errorMessage }),
  setDofPickMode: (dofPickMode) => set({ dofPickMode }),
  setDofReticle: (dofReticle) => set({ dofReticle }),
  setViewMode: (viewMode) => set({ viewMode }),

  selectHistoryItem: (id) =>
    set({
      viewMode: "history",
      selectedHistoryId: id,
    }),

  toggleCompareItem: (id) =>
    set((s) => {
      if (!s.compareAId || (s.compareAId && s.compareBId)) {
        return { compareAId: id, compareBId: null };
      }
      if (s.compareAId === id) {
        return { compareAId: null, compareBId: null, viewMode: "live" };
      }
      return { compareBId: id, viewMode: "compare" };
    }),

  setQueueDrawerOpen: (queueDrawerOpen) => set({ queueDrawerOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
}));
