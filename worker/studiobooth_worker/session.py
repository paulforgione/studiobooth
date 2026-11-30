"""Persistent headless Blender Cycles worker session.

Manages Model loading, Stage configuration, adaptive progressive preview rendering
(drag -> refine -> settled with immediate preemption on new input), worker-side
click-to-focus raycasting, and final high-resolution / multi-pass Render execution.
"""

from __future__ import annotations

import os
import tempfile
import time
from pathlib import Path
from typing import Any

from .colors import ColorRegistry
from .compositor import configure_output_and_compositor, finalize_split_png_layers
from .devices import configure_cycles_compute, probe_compute_devices
from .ldr_binary_loader import load_sbscene_into_blender
from .ldraw_index import PartLibraryIndex
from .ldraw_parser import LDrawModelLoader, build_blender_scene_from_parsed
from .lighting import apply_lighting
from .protocol import StdinCommandReader, emit_event
from .shaders import LegoShaderFactory, RealismSettings
from .stage import apply_camera, apply_floor_and_backdrop, compute_auto_fit_camera, raycast_focus_from_uv

QUALITY_SAMPLES: dict[str, int] = {
    "draft": 32,
    "medium": 128,
    "high": 256,
    "ultra": 512,
}


def _reset_blender_scene(bpy_module: Any) -> Any:
    """Clear the default startup cube/light/camera and configure studio color management."""
    bpy_module.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy_module.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015

    # Transparent polycarbonate & stacked windscreens require >=12 bounces (PRD Section 6)
    scene.cycles.max_bounces = 12
    scene.cycles.diffuse_bounces = 6
    scene.cycles.glossy_bounces = 6
    scene.cycles.transmission_bounces = 12
    scene.cycles.transparent_max_bounces = 12
    scene.cycles.volume_bounces = 2
    scene.cycles.sample_clamp_indirect = 10.0

    # Photographic AgX / Filmic color management
    vs = scene.view_settings
    for view_transform in ("AgX", "Filmic", "Standard"):
        try:
            vs.view_transform = view_transform
            break
        except Exception:
            continue
    try:
        vs.look = "AgX - Medium High Contrast" if vs.view_transform == "AgX" else "None"
    except Exception:
        pass
    vs.exposure = 0.0
    vs.gamma = 1.0
    return scene


class WorkerSession:
    """Stateful headless Blender session serving both persistent IPC and one-shot CLI renders."""

    def __init__(self, bpy_module: Any, preview_dir: Path | None = None) -> None:
        self.bpy = bpy_module
        self.scene = _reset_blender_scene(bpy_module)
        self.preview_dir = preview_dir or Path(tempfile.mkdtemp(prefix="studiobooth_preview_"))
        self.preview_dir.mkdir(parents=True, exist_ok=True)

        self.color_registry = ColorRegistry()
        self.shader_factory = LegoShaderFactory(bpy_module)
        self.part_index = PartLibraryIndex()

        self.active_compute: dict[str, Any] = configure_cycles_compute(bpy_module, self.scene)
        self.bbox_min: list[float] = [-0.05, -0.05, 0.0]
        self.bbox_max: list[float] = [0.05, 0.05, 0.05]
        self.root_offset: list[float] = [0.0, 0.0, 0.0]
        self.loaded_model_path: str | None = None
        self.loaded_stud_logos: bool = False
        self.loaded_seam_mode: str = "subtle"
        self.current_stage: dict[str, Any] = {}
        self.frame_counter: int = 0

    def configure_library(self, library_cfg: dict[str, Any]) -> None:
        manifest_path = library_cfg.get("manifest_path")
        if manifest_path and Path(manifest_path).is_file():
            self.part_index = PartLibraryIndex.from_manifest_file(manifest_path)
        else:
            self.part_index = PartLibraryIndex.build_from_roots(
                custom_packs=library_cfg.get("custom_packs"),
                studio_custom_parts=library_cfg.get("studio_custom_parts"),
                studio_new_parts_updates=library_cfg.get("studio_new_parts_updates"),
                ldraw_roots=library_cfg.get("ldraw_roots"),
            )

        self.color_registry = ColorRegistry()
        for ld_cfg in library_cfg.get("ldconfig_paths") or []:
            self.color_registry.load_ldconfig(ld_cfg)
        studio_color_def = library_cfg.get("studio_color_definition")
        if studio_color_def:
            self.color_registry.load_studio_color_definition(studio_color_def)

    def load_model(self, params: dict[str, Any]) -> dict[str, Any]:
        model_path = str(params["model_path"])
        if "library" in params and params["library"]:
            self.configure_library(params["library"])

        realism_cfg = params.get("realism") or {}
        stud_logos = bool(realism_cfg.get("stud_logos", False))
        seam_mode = str(realism_cfg.get("bevel_mode", "subtle"))

        # Reset scene cleanly on new Model load
        self.scene = _reset_blender_scene(self.bpy)
        self.active_compute = configure_cycles_compute(
            self.bpy,
            self.scene,
            preferred_backend=str(params.get("compute_backend", "AUTO")),
            denoiser=str(params.get("denoiser", "OIDN")),
        )
        self.shader_factory = LegoShaderFactory(
            self.bpy,
            RealismSettings(
                bevel_mode=seam_mode,
                micro_scratches=float(realism_cfg.get("micro_scratches", 0.25)),
                fingerprints=float(realism_cfg.get("fingerprints", 0.15)),
                color_variation=bool(realism_cfg.get("color_variation", True)),
            ),
        )

        sbscene_path = params.get("sbscene_path")
        if sbscene_path and Path(str(sbscene_path)).is_file():
            stats = load_sbscene_into_blender(
                self.bpy,
                sbscene_path,
                self.color_registry,
                self.shader_factory,
            )
            color_space = "ldraw"
        else:
            tex_cache = self.preview_dir / "pe_tex_cache"
            loader = LDrawModelLoader(
                part_index=self.part_index,
                tex_cache_dir=tex_cache,
                stud_logos=stud_logos,
            )
            parsed = loader.parse(model_path)
            stats = build_blender_scene_from_parsed(
                self.bpy,
                parsed,
                self.color_registry,
                self.shader_factory,
                seam_gap_mode=seam_mode,
            )
            stats["geometry_engine"] = "python_fallback"
            color_space = parsed.color_space

        self.bbox_min = stats["bbox_min"]
        self.bbox_max = stats["bbox_max"]
        self.root_offset = stats["root_offset"]
        self.loaded_model_path = model_path
        self.loaded_stud_logos = stud_logos
        self.loaded_seam_mode = seam_mode

        auto_cam = compute_auto_fit_camera(self.bbox_min, self.bbox_max)
        return {
            **stats,
            "color_space": color_space,
            "auto_camera": auto_cam,
            "compute": self.active_compute,
        }

    def apply_stage(self, stage_cfg: dict[str, Any]) -> None:
        self.current_stage = stage_cfg

        # Reload model geometry only if stud_logos or seam_mode changed
        realism_cfg = stage_cfg.get("realism") or {}
        want_stud_logos = bool(realism_cfg.get("stud_logos", False))
        want_seam_mode = str(realism_cfg.get("bevel_mode", "subtle"))
        if self.loaded_model_path and (
            want_stud_logos != self.loaded_stud_logos or want_seam_mode != self.loaded_seam_mode
        ):
            self.load_model(
                {
                    "model_path": self.loaded_model_path,
                    "realism": realism_cfg,
                    "compute_backend": self.active_compute.get("backend", "AUTO"),
                    "denoiser": self.active_compute.get("denoiser", "OIDN"),
                }
            )
        else:
            self.shader_factory.update_realism(
                RealismSettings(
                    bevel_mode=want_seam_mode,
                    micro_scratches=float(realism_cfg.get("micro_scratches", 0.25)),
                    fingerprints=float(realism_cfg.get("fingerprints", 0.15)),
                    color_variation=bool(realism_cfg.get("color_variation", True)),
                )
            )

        out_cfg = stage_cfg.get("output") or {}
        self.scene.render.resolution_x = max(64, int(out_cfg.get("width", 1920)))
        self.scene.render.resolution_y = max(64, int(out_cfg.get("height", 1080)))
        self.scene.render.resolution_percentage = 100

        bg_cfg = stage_cfg.get("background") or {}
        apply_floor_and_backdrop(self.bpy, self.scene, bg_cfg, self.bbox_min, self.bbox_max)
        apply_lighting(
            self.bpy,
            self.scene,
            stage_cfg.get("lighting") or {},
            self.bbox_min,
            self.bbox_max,
            background_cfg=bg_cfg,
        )
        apply_camera(
            self.bpy,
            self.scene,
            stage_cfg.get("camera") or {},
            self.bbox_min,
            self.bbox_max,
        )

    def _render_preview_pass(
        self,
        width: int,
        height: int,
        samples: int,
        use_denoising: bool,
        max_bounces: int,
        tier: str,
    ) -> dict[str, Any]:
        self.frame_counter += 1
        seq = self.frame_counter

        self.scene.render.resolution_x = max(160, width)
        self.scene.render.resolution_y = max(90, height)
        self.scene.render.resolution_percentage = 100
        self.scene.cycles.samples = samples
        self.scene.cycles.use_denoising = use_denoising
        if hasattr(self.scene.cycles, "use_auto_tile"):
            self.scene.cycles.use_auto_tile = False
        self.scene.cycles.max_bounces = max_bounces
        self.scene.cycles.transmission_bounces = max(8, max_bounces)
        self.scene.cycles.transparent_max_bounces = max(8, max_bounces)
        if hasattr(self.scene, "use_nodes"):
            self.scene.use_nodes = False

        bg_mode = str((self.current_stage.get("background") or {}).get("mode", "seamless")).lower()
        img_s = self.scene.render.image_settings
        if bg_mode == "transparent":
            img_s.file_format = "PNG"
            img_s.color_mode = "RGBA"
            img_s.color_depth = "8"
            ext = "png"
        else:
            img_s.file_format = "JPEG"
            img_s.color_mode = "RGB"
            img_s.quality = 86 if tier == "drag" else 92
            ext = "jpg"

        tmp_path = self.preview_dir / f"preview_{seq:06d}.tmp.{ext}"
        final_path = self.preview_dir / f"preview_{seq:06d}.{ext}"
        self.scene.render.filepath = str(tmp_path)
        self.scene.render.use_file_extension = False

        t0 = time.monotonic()
        self.bpy.ops.render.render(write_still=True)
        elapsed_ms = int((time.monotonic() - t0) * 1000)

        if tmp_path.exists():
            os.replace(tmp_path, final_path)

        # Clean up older preview files to keep temp dir bounded (keep last 16 frames)
        old_seq = seq - 16
        if old_seq > 0:
            for old_ext in ("jpg", "png"):
                old_p = self.preview_dir / f"preview_{old_seq:06d}.{old_ext}"
                if old_p.exists():
                    try:
                        old_p.unlink()
                    except OSError:
                        pass

        return {
            "seq": seq,
            "width": self.scene.render.resolution_x,
            "height": self.scene.render.resolution_y,
            "samples": samples,
            "tier": tier,
            "elapsed_ms": elapsed_ms,
            "frame_path": str(final_path),
        }

    def render_final(self, params: dict[str, Any], req_id: str | None = None) -> dict[str, Any]:
        """Execute a full-quality Cycles render (PNG/JPEG/Multi-Layer EXR + optional split PNGs)."""
        stage_cfg = params.get("stage") or self.current_stage
        output_path = str(params["output_path"])

        if params.get("model_path") and (
            params["model_path"] != self.loaded_model_path or params.get("sbscene_path")
        ):
            emit_event(
                "progress",
                {"phase": "Building Brick Geometry...", "percent": 10},
                req_id=req_id,
            )
            self.load_model(
                {
                    "model_path": params["model_path"],
                    "sbscene_path": params.get("sbscene_path"),
                    "library": params.get("library"),
                    "realism": stage_cfg.get("realism"),
                    "compute_backend": params.get("compute_backend", "AUTO"),
                    "denoiser": params.get("denoiser", "OIDN"),
                }
            )

        self.apply_stage(stage_cfg)
        out_cfg = stage_cfg.get("output") or {}
        quality = str(out_cfg.get("quality", "medium")).lower()
        samples = int(out_cfg.get("samples") or QUALITY_SAMPLES.get(quality, 128))

        self.scene.cycles.samples = samples
        self.scene.cycles.use_adaptive_sampling = True
        self.scene.cycles.use_denoising = True
        self.scene.cycles.max_bounces = 12
        self.scene.cycles.transmission_bounces = 12
        self.scene.cycles.transparent_max_bounces = 12

        # Tile high-res GPU final renders (especially Apple Silicon Metal) so each command buffer
        # completes well under the macOS GPU watchdog timeout even on 12-bounce trans close-ups.
        pixels = self.scene.render.resolution_x * self.scene.render.resolution_y
        if hasattr(self.scene.cycles, "use_auto_tile"):
            if self.active_compute.get("backend") == "METAL" and pixels >= 640 * 360:
                self.scene.cycles.use_auto_tile = True
                self.scene.cycles.tile_size = 512
            elif pixels >= 2560 * 1440:
                self.scene.cycles.use_auto_tile = True
                self.scene.cycles.tile_size = 1024
            else:
                self.scene.cycles.use_auto_tile = False

        expected_outputs = configure_output_and_compositor(
            self.bpy,
            self.scene,
            output_path=output_path,
            output_cfg=out_cfg,
            bbox_min=self.bbox_min,
            bbox_max=self.bbox_max,
        )

        emit_event(
            "progress",
            {
                "phase": f"Rendering ({samples} samples on {self.active_compute['backend']})...",
                "sample": 0,
                "total_samples": samples,
                "percent": 10,
            },
            req_id=req_id,
        )

        t0 = time.monotonic()
        try:
            self.bpy.ops.render.render(write_still=True)
        except RuntimeError as exc:
            err_lower = str(exc).lower()
            if (
                "command buffer" in err_lower or "gpu hang" in err_lower
            ) and hasattr(self.scene.cycles, "use_auto_tile"):
                # Retry cleanly with smaller 256px tiles if a heavy close-up tripped GPU watchdog
                self.scene.cycles.use_auto_tile = True
                self.scene.cycles.tile_size = 256
                emit_event(
                    "progress",
                    {
                        "phase": f"Retrying with smaller GPU tiles ({samples} spp)...",
                        "sample": 0,
                        "total_samples": samples,
                        "percent": 12,
                    },
                    req_id=req_id,
                )
                self.bpy.ops.render.render(write_still=True)
            else:
                raise
        elapsed_s = round(time.monotonic() - t0, 2)

        if out_cfg.get("export_png_layers"):
            finalize_split_png_layers(output_path)

        existing_outputs = [p for p in expected_outputs if Path(p).exists()]
        emit_event(
            "progress",
            {
                "phase": "Complete",
                "sample": samples,
                "total_samples": samples,
                "percent": 100,
                "elapsed_seconds": elapsed_s,
            },
            req_id=req_id,
        )
        return {
            "output_path": output_path,
            "outputs": existing_outputs,
            "samples": samples,
            "elapsed_seconds": elapsed_s,
            "compute": self.active_compute,
        }

    def run_ipc_loop(self) -> None:
        """Serve persistent NDJSON IPC commands until shutdown or stdin EOF."""
        reader = StdinCommandReader()
        reader.start()

        emit_event(
            "ready",
            {
                "blender_version": list(self.bpy.app.version),
                "compute": self.active_compute,
                "devices": probe_compute_devices(self.bpy),
            },
        )

        while True:
            cmd = reader.next_command()
            if cmd is None:
                break
            action = cmd.get("cmd")
            req_id = cmd.get("req_id")
            params = cmd.get("params") or {}

            try:
                if action == "shutdown":
                    emit_event("shutdown_ack", {}, req_id=req_id)
                    break

                elif action == "ping":
                    emit_event("pong", {"ok": True}, req_id=req_id)

                elif action == "probe_devices":
                    emit_event("devices", probe_compute_devices(self.bpy), req_id=req_id)

                elif action == "configure_compute":
                    self.active_compute = configure_cycles_compute(
                        self.bpy,
                        self.scene,
                        preferred_backend=str(params.get("backend", "AUTO")),
                        denoiser=str(params.get("denoiser", "OIDN")),
                    )
                    emit_event("compute_configured", self.active_compute, req_id=req_id)

                elif action == "load_model":
                    emit_event("progress", {"phase": "Building Brick Geometry...", "percent": 20}, req_id=req_id)
                    result = self.load_model(params)
                    emit_event("model_loaded", result, req_id=req_id)
                    emit_event("progress", {"phase": "Complete", "percent": 100}, req_id=req_id)

                elif action == "raycast_focus":
                    res = raycast_focus_from_uv(
                        self.bpy,
                        self.scene,
                        u=float(params.get("u", 0.5)),
                        v=float(params.get("v", 0.5)),
                    )
                    emit_event("raycast_result", res, req_id=req_id)

                elif action in ("update_stage", "render_preview"):
                    seq = int(cmd.get("_seq", 0))
                    # Coalesce stale preview requests immediately
                    if reader.has_newer_preview(seq):
                        continue

                    stage_cfg = params.get("stage")
                    if stage_cfg:
                        self.apply_stage(stage_cfg)

                    vp_w = max(240, min(1920, int(params.get("viewport_width", 960))))
                    vp_h = max(135, min(1080, int(params.get("viewport_height", 540))))
                    interactive = bool(params.get("interactive", False))

                    if interactive:
                        # Fast drag frame: 1/3 resolution, 2 samples, low bounce cap
                        frame = self._render_preview_pass(
                            width=max(200, vp_w // 3),
                            height=max(112, vp_h // 3),
                            samples=2,
                            use_denoising=False,
                            max_bounces=4,
                            tier="drag",
                        )
                        emit_event("preview_frame", frame, req_id=req_id)
                        emit_event("progress", {"phase": "Complete", "percent": 100}, req_id=req_id)
                    else:
                        # Progressive refinement ladder with preemption between tiers
                        ladder = (
                            (max(320, vp_w // 2), max(180, vp_h // 2), 4, True, 8, "refine"),
                            (vp_w, vp_h, 16, True, 12, "refine"),
                            (vp_w, vp_h, 32, True, 12, "settled"),
                        )
                        for lw, lh, spp, denoise, bounces, tier in ladder:
                            if reader.has_newer_preview(seq) or reader.is_cancelled():
                                break
                            frame = self._render_preview_pass(lw, lh, spp, denoise, bounces, tier)
                            emit_event("preview_frame", frame, req_id=req_id)
                        emit_event("progress", {"phase": "Complete", "percent": 100}, req_id=req_id)

                elif action == "render_final":
                    reader.clear_cancel()
                    result = self.render_final(params, req_id=req_id)
                    emit_event("render_complete", result, req_id=req_id)

                elif action == "cancel":
                    reader.clear_cancel()
                    emit_event("cancelled", {}, req_id=req_id)

            except Exception as exc:
                emit_event("error", {"message": str(exc), "cmd": action}, req_id=req_id)
