import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";

import type {
  AppSettings,
  BlenderInfo,
  BootstrapState,
  CustomPartPack,
  RenderJob,
  Stage,
  StagePreset,
} from "../types";

export const api = {
  getBootstrapState: () => invoke<BootstrapState>("get_bootstrap_state"),
  probeComputeDevices: () => invoke<{ recommended_backend: string; devices: unknown[] }>("probe_compute_devices"),
  openModel: (path: string, realism: Stage["realism"]) =>
    invoke<{
      extracted: {
        source_path: string;
        model_name: string;
        cameras: unknown[];
        was_encrypted: boolean;
      };
      thumbnail_url: string | null;
      wireframe_url: string | null;
      worker: {
        brick_count: number;
        unique_meshes: number;
        bbox_min: [number, number, number];
        bbox_max: [number, number, number];
        root_offset: [number, number, number];
        missing_parts: string[];
        auto_camera: Partial<Stage["camera"]>;
        compute: { backend: string; devices: string[]; denoiser: string };
      };
    }>("open_model", { path, realism }),
  updateStagePreview: (
    stage: Stage,
    viewportWidth: number,
    viewportHeight: number,
    interactive: boolean
  ) =>
    invoke<void>("update_stage_preview", {
      stage,
      viewportWidth,
      viewportHeight,
      interactive,
    }),
  raycastFocus: (u: number, v: number) =>
    invoke<{ hit: boolean; distance?: number; part_name?: string; reason?: string }>(
      "raycast_focus",
      { u, v }
    ),
  enqueueRender: (stage: Stage) => invoke<RenderJob>("enqueue_render", { stage }),
  startQueue: () => invoke<void>("start_queue"),
  pauseQueue: () => invoke<void>("pause_queue"),
  cancelActiveRender: () => invoke<void>("cancel_active_render"),
  removeQueueJob: (jobId: string) => invoke<void>("remove_queue_job", { jobId }),
  clearCompletedJobs: () => invoke<void>("clear_completed_jobs"),
  saveStagePreset: (name: string, stage: Stage) =>
    invoke<StagePreset[]>("save_stage_preset", { name, stage }),
  deleteStagePreset: (presetId: string) =>
    invoke<StagePreset[]>("delete_stage_preset", { presetId }),
  importCustomPackZip: (zipPath: string) =>
    invoke<CustomPartPack>("import_custom_pack_zip", { zipPath }),
  linkCustomPackFolder: (folderPath: string) =>
    invoke<CustomPartPack>("link_custom_pack_folder", { folderPath }),
  removeCustomPack: (packId: string) =>
    invoke<CustomPartPack[]>("remove_custom_pack", { packId }),
  updateSettings: (newSettings: AppSettings) =>
    invoke<{ blender: BlenderInfo | null; discovered: unknown; indexed_parts: number }>(
      "update_settings",
      { newSettings }
    ),
  downloadManagedBlender: () => invoke<BlenderInfo>("download_managed_blender"),
  downloadLdrawComplete: () => invoke<string>("download_ldraw_complete"),

  pickModelFile: async (): Promise<string | null> => {
    const selected = await open({
      multiple: false,
      filters: [{ name: "BrickLink Studio / LDraw Model", extensions: ["io", "ldr", "mpd"] }],
    });
    return typeof selected === "string" ? selected : null;
  },
  pickHdriFile: async (): Promise<string | null> => {
    const selected = await open({
      multiple: false,
      filters: [{ name: "HDRI Environment", extensions: ["hdr", "exr"] }],
    });
    return typeof selected === "string" ? selected : null;
  },
  pickZipFile: async (): Promise<string | null> => {
    const selected = await open({
      multiple: false,
      filters: [{ name: "Custom Part Pack (.zip)", extensions: ["zip"] }],
    });
    return typeof selected === "string" ? selected : null;
  },
  pickFolder: async (title?: string): Promise<string | null> => {
    const selected = await open({
      directory: true,
      multiple: false,
      title,
    });
    return typeof selected === "string" ? selected : null;
  },
  pickExecutable: async (title?: string): Promise<string | null> => {
    const selected = await open({
      multiple: false,
      title,
    });
    return typeof selected === "string" ? selected : null;
  },
  revealInFileManager: (path: string) => revealItemInDir(path),
  openExternalUrl: async (url: string) => {
    try {
      await openUrl(url);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  },
  listenEvent: <T>(eventName: string, handler: (payload: T) => void): Promise<UnlistenFn> =>
    listen<T>(eventName, (ev) => handler(ev.payload)),
  onDragDrop: (
    handler: (event: { type: "enter" | "over" | "drop" | "leave"; paths: string[] }) => void
  ): Promise<UnlistenFn> =>
    getCurrentWindow().onDragDropEvent((ev) => {
      const payload = ev.payload;
      if (payload.type === "enter") {
        handler({ type: "enter", paths: payload.paths });
      } else if (payload.type === "over") {
        handler({ type: "over", paths: [] });
      } else if (payload.type === "drop") {
        handler({ type: "drop", paths: payload.paths });
      } else {
        handler({ type: "leave", paths: [] });
      }
    }),
};
