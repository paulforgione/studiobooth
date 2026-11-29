use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StudioCamera {
    pub id: String,
    pub name: String,
    pub orthographic: bool,
    pub field_of_view: f64,
    pub distance_cm: f64,
    pub transformation: Vec<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CameraSettings {
    pub preset_id: String, // "auto" or Studio camera refID
    pub auto_fit: bool,
    pub target: [f64; 3],
    pub distance: f64,
    pub azimuth_deg: f64,
    pub elevation_deg: f64,
    pub focal_length_mm: f64,
    pub orthographic: bool,
    pub dof_enabled: bool,
    pub focus_distance: f64,
    pub aperture_fstop: f64,
}

impl Default for CameraSettings {
    fn default() -> Self {
        Self {
            preset_id: "auto".into(),
            auto_fit: true,
            target: [0.0, 0.0, 0.05],
            distance: 0.45,
            azimuth_deg: -52.0,
            elevation_deg: 24.0,
            focal_length_mm: 50.0,
            orthographic: false,
            dof_enabled: false,
            focus_distance: 0.45,
            aperture_fstop: 4.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LightingSettings {
    pub preset_id: String, // studio_softbox | warm_dawn | outdoor_piazza | dramatic_rim | studio_hdr | custom
    pub hdri_path: Option<String>,
    pub rotation_deg: f64,
    pub exposure: f64,
}

impl Default for LightingSettings {
    fn default() -> Self {
        Self {
            preset_id: "studio_softbox".into(),
            hdri_path: None,
            rotation_deg: 0.0,
            exposure: 1.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackgroundSettings {
    pub mode: String, // transparent | solid | seamless
    pub color: [f64; 3],
    pub shadow_catcher: bool,
    pub floor_roughness: f64,
}

impl Default for BackgroundSettings {
    fn default() -> Self {
        Self {
            mode: "seamless".into(),
            color: [0.92, 0.93, 0.95],
            shadow_catcher: true,
            floor_roughness: 0.35,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RealismSettings {
    pub stud_logos: bool,
    pub bevel_mode: String, // none | subtle | realistic
    pub micro_scratches: f64,
    pub fingerprints: f64,
    pub color_variation: bool,
}

impl Default for RealismSettings {
    fn default() -> Self {
        Self {
            stud_logos: true,
            bevel_mode: "subtle".into(),
            micro_scratches: 0.25,
            fingerprints: 0.15,
            color_variation: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OutputSettings {
    pub width: u32,
    pub height: u32,
    pub lock_aspect: bool,
    pub quality: String, // draft | medium | high | ultra
    pub samples: u32,
    pub format: String, // png8 | png16 | jpeg | exr_multilayer
    pub export_png_layers: bool,
    pub output_dir: String,
}

impl Default for OutputSettings {
    fn default() -> Self {
        let default_dir = directories::UserDirs::new()
            .and_then(|u| u.picture_dir().map(|p| p.join("StudioBooth")))
            .unwrap_or_else(|| std::env::temp_dir().join("StudioBoothRenders"));
        Self {
            width: 1920,
            height: 1080,
            lock_aspect: true,
            quality: "medium".into(),
            samples: 128,
            format: "png8".into(),
            export_png_layers: false,
            output_dir: default_dir.to_string_lossy().to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Stage {
    pub camera: CameraSettings,
    pub lighting: LightingSettings,
    pub background: BackgroundSettings,
    pub realism: RealismSettings,
    pub output: OutputSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StagePreset {
    pub id: String,
    pub name: String,
    pub lighting: LightingSettings,
    pub background: BackgroundSettings,
    pub realism: RealismSettings,
    pub output: OutputSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LightingEnvironmentItem {
    pub id: String,
    pub name: String,
    pub source: String, // builtin | studio | custom
    pub description: String,
    pub hdri_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomPartPack {
    pub id: String,
    pub name: String,
    pub path: String,
    pub managed: bool, // true if imported from .zip into app data
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoveredStudioPaths {
    pub studio_ldraw_dir: Option<String>,
    pub studio_custom_parts_dir: Option<String>,
    pub studio_new_parts_updates_dir: Option<String>,
    pub studio_hdr_dir: Option<String>,
    pub studio_color_definition: Option<String>,
    pub standalone_ldraw_dir: Option<String>,
    pub studio_hdris: Vec<LightingEnvironmentItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlenderInfo {
    pub path: String,
    pub version: String,
    pub major: u32,
    pub minor: u32,
    pub supported: bool,
    pub managed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComputeDeviceInfo {
    pub id: String,
    pub name: String,
    pub backend: String,
    pub is_gpu: bool,
    pub recommended: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub blender_path_override: Option<String>,
    pub studio_ldraw_override: Option<String>,
    pub standalone_ldraw_dir: Option<String>,
    pub custom_part_packs: Vec<CustomPartPack>,
    pub compute_backend: String, // AUTO | OPTIX | CUDA | HIP | ONEAPI | METAL | CPU
    pub denoiser: String,        // OIDN | OPTIX
    pub default_output_dir: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            blender_path_override: None,
            studio_ldraw_override: None,
            standalone_ldraw_dir: None,
            custom_part_packs: Vec::new(),
            compute_backend: "AUTO".into(),
            denoiser: "OIDN".into(),
            default_output_dir: OutputSettings::default().output_dir,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RenderJobStatus {
    Pending,
    Running,
    Completed,
    Failed,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RenderJob {
    pub id: String,
    pub model_path: String,
    pub model_name: String,
    pub stage: Stage,
    pub output_path: String,
    pub status: RenderJobStatus,
    pub created_at: String,
    pub completed_at: Option<String>,
    pub outputs: Vec<String>,
    pub elapsed_seconds: Option<f64>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct RenderQueueState {
    pub paused: bool,
    pub active_job_id: Option<String>,
    pub jobs: Vec<RenderJob>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RenderHistoryItem {
    pub id: String,
    pub model_name: String,
    pub output_path: String,
    pub preview_image_path: String,
    pub format: String,
    pub width: u32,
    pub height: u32,
    pub samples: u32,
    pub elapsed_seconds: f64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtractedModel {
    pub source_path: String,
    pub model_name: String,
    pub temp_dir: Option<String>,
    pub ldr_entry_path: String,
    pub thumbnail_path: Option<String>,
    pub cameras: Vec<StudioCamera>,
    pub was_encrypted: bool,
}
