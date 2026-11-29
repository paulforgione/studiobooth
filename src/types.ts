export interface StudioCamera {
  id: string;
  name: string;
  orthographic: boolean;
  field_of_view: number;
  distance_cm: number;
  transformation: number[];
}

export interface CameraSettings {
  preset_id: string;
  auto_fit: boolean;
  target: [number, number, number];
  distance: number;
  azimuth_deg: number;
  elevation_deg: number;
  focal_length_mm: number;
  orthographic: boolean;
  dof_enabled: boolean;
  focus_distance: number;
  aperture_fstop: number;
}

export interface LightingSettings {
  preset_id: string;
  hdri_path: string | null;
  rotation_deg: number;
  exposure: number;
}

export interface BackgroundSettings {
  mode: "transparent" | "solid" | "seamless";
  color: [number, number, number];
  shadow_catcher: boolean;
  floor_roughness: number;
}

export interface RealismSettings {
  stud_logos: boolean;
  bevel_mode: "none" | "subtle" | "realistic";
  micro_scratches: number;
  fingerprints: number;
  color_variation: boolean;
}

export interface OutputSettings {
  width: number;
  height: number;
  lock_aspect: boolean;
  quality: "draft" | "medium" | "high" | "ultra";
  samples: number;
  format: "png8" | "png16" | "jpeg" | "exr_multilayer";
  export_png_layers: boolean;
  output_dir: string;
}

export interface Stage {
  camera: CameraSettings;
  lighting: LightingSettings;
  background: BackgroundSettings;
  realism: RealismSettings;
  output: OutputSettings;
}

export interface StagePreset {
  id: string;
  name: string;
  lighting: LightingSettings;
  background: BackgroundSettings;
  realism: RealismSettings;
  output: OutputSettings;
}

export interface LightingEnvironmentItem {
  id: string;
  name: string;
  source: "builtin" | "studio" | "custom";
  description: string;
  hdri_path: string | null;
}

export interface CustomPartPack {
  id: string;
  name: string;
  path: string;
  managed: boolean;
  enabled: boolean;
}

export interface DiscoveredStudioPaths {
  studio_ldraw_dir: string | null;
  studio_custom_parts_dir: string | null;
  studio_new_parts_updates_dir: string | null;
  studio_hdr_dir: string | null;
  studio_color_definition: string | null;
  standalone_ldraw_dir: string | null;
  studio_hdris: LightingEnvironmentItem[];
}

export interface BlenderInfo {
  path: string;
  version: string;
  major: number;
  minor: number;
  supported: boolean;
  managed: boolean;
}

export interface ComputeDeviceInfo {
  id: string;
  name: string;
  backend: string;
  is_gpu: boolean;
  recommended: boolean;
}

export interface AppSettings {
  blender_path_override: string | null;
  studio_ldraw_override: string | null;
  standalone_ldraw_dir: string | null;
  custom_part_packs: CustomPartPack[];
  compute_backend: string;
  denoiser: string;
  default_output_dir: string;
}

export type RenderJobStatus = "pending" | "running" | "completed" | "failed" | "cancelled";

export interface RenderJob {
  id: string;
  model_path: string;
  model_name: string;
  stage: Stage;
  output_path: string;
  status: RenderJobStatus;
  created_at: string;
  completed_at: string | null;
  outputs: string[];
  elapsed_seconds: number | null;
  error: string | null;
}

export interface RenderQueueState {
  paused: boolean;
  active_job_id: string | null;
  jobs: RenderJob[];
}

export interface RenderHistoryItem {
  id: string;
  model_name: string;
  output_path: string;
  preview_image_path: string;
  format: string;
  width: number;
  height: number;
  samples: number;
  elapsed_seconds: number;
  created_at: string;
}

export interface BootstrapState {
  settings: AppSettings;
  discovered: DiscoveredStudioPaths;
  blender: BlenderInfo | null;
  lighting_environments: LightingEnvironmentItem[];
  queue: RenderQueueState;
  presets: StagePreset[];
  history: RenderHistoryItem[];
  default_stage: Stage;
}

export interface LoadedModelState {
  sourcePath: string;
  modelName: string;
  cameras: StudioCamera[];
  brickCount: number;
  uniqueMeshes: number;
  bboxMin: [number, number, number];
  bboxMax: [number, number, number];
  rootOffset: [number, number, number];
  missingParts: string[];
  wasEncrypted: boolean;
  autoCamera: Partial<CameraSettings>;
}

export interface PreviewFrameEvent {
  seq: number;
  width: number;
  height: number;
  samples: number;
  tier: "drag" | "refine" | "settled";
  elapsed_ms: number;
  preview_url: string;
}

export interface WorkerProgressEvent {
  phase: string;
  sample?: number;
  total_samples?: number;
  percent: number;
  remaining?: string | null;
  elapsed_seconds?: number;
}
