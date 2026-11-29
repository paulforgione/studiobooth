"""Cross-platform Cycles Compute Device probing and configuration.

Priority order: OPTIX -> CUDA -> HIP (+HIP-RT on 5.0+) -> ONEAPI -> METAL -> CPU.
"""

from __future__ import annotations

import platform
from dataclasses import asdict, dataclass
from typing import Any

from .compat import configure_hiprt

BACKEND_PRIORITY: tuple[str, ...] = ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL")


@dataclass(frozen=True)
class ComputeDeviceInfo:
    id: str
    name: str
    backend: str
    is_gpu: bool
    recommended: bool = False

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _get_cycles_prefs(bpy_module: Any) -> Any:
    addon = bpy_module.context.preferences.addons.get("cycles")
    if addon is None:
        bpy_module.ops.preferences.addon_enable(module="cycles")
        addon = bpy_module.context.preferences.addons.get("cycles")
    return addon.preferences


def _probe_backend_devices(cycles_prefs: Any, backend: str) -> list[Any]:
    try:
        cycles_prefs.compute_device_type = backend
        cycles_prefs.get_devices()
    except Exception:
        return []
    return [d for d in cycles_prefs.devices if getattr(d, "type", "") == backend]


def probe_compute_devices(bpy_module: Any) -> dict[str, Any]:
    """Enumerate all available Cycles Compute Devices and choose the fastest default."""
    cycles_prefs = _get_cycles_prefs(bpy_module)
    found: list[ComputeDeviceInfo] = []
    recommended_backend = "CPU"
    recommended_assigned = False

    # On macOS only METAL is relevant among GPU backends; probing others is harmless but unnecessary.
    candidates = ("METAL",) if platform.system() == "Darwin" else BACKEND_PRIORITY

    for backend in candidates:
        devices = _probe_backend_devices(cycles_prefs, backend)
        if not devices:
            continue
        is_first_gpu_backend = not recommended_assigned
        if is_first_gpu_backend:
            recommended_backend = backend
            recommended_assigned = True
        for idx, dev in enumerate(devices):
            found.append(
                ComputeDeviceInfo(
                    id=f"{backend}:{idx}",
                    name=str(getattr(dev, "name", backend)),
                    backend=backend,
                    is_gpu=True,
                    recommended=is_first_gpu_backend,
                )
            )

    # Always include CPU fallback.
    cpu_name = platform.processor() or platform.machine() or "CPU"
    try:
        cycles_prefs.compute_device_type = "NONE"
        cycles_prefs.get_devices()
        for dev in cycles_prefs.devices:
            if getattr(dev, "type", "") == "CPU":
                cpu_name = str(getattr(dev, "name", cpu_name))
                break
    except Exception:
        pass

    found.append(
        ComputeDeviceInfo(
            id="CPU:0",
            name=cpu_name,
            backend="CPU",
            is_gpu=False,
            recommended=not recommended_assigned,
        )
    )

    return {
        "recommended_backend": recommended_backend,
        "devices": [d.to_dict() for d in found],
    }


def configure_cycles_compute(
    bpy_module: Any,
    scene: Any,
    preferred_backend: str = "AUTO",
    denoiser: str = "OIDN",
) -> dict[str, Any]:
    """Configure Cycles compute backend and denoiser on the active scene.

    Returns metadata describing the active backend, enabled device names, and denoiser.
    """
    scene.render.engine = "CYCLES"
    cycles_prefs = _get_cycles_prefs(bpy_module)

    target_backend = preferred_backend.upper() if preferred_backend else "AUTO"
    if target_backend == "AUTO":
        probe = probe_compute_devices(bpy_module)
        target_backend = probe["recommended_backend"]

    enabled_names: list[str] = []
    hiprt_enabled = False

    if target_backend != "CPU":
        gpu_devices = _probe_backend_devices(cycles_prefs, target_backend)
        if gpu_devices:
            cycles_prefs.compute_device_type = target_backend
            if target_backend == "HIP":
                hiprt_enabled = configure_hiprt(cycles_prefs, bpy_module)
            for dev in cycles_prefs.devices:
                use_dev = getattr(dev, "type", "") == target_backend
                dev.use = use_dev
                if use_dev:
                    enabled_names.append(str(getattr(dev, "name", target_backend)))
            scene.cycles.device = "GPU"
        else:
            target_backend = "CPU"

    if target_backend == "CPU":
        try:
            cycles_prefs.compute_device_type = "NONE"
            cycles_prefs.get_devices()
            for dev in cycles_prefs.devices:
                dev.use = getattr(dev, "type", "") == "CPU"
                if dev.use:
                    enabled_names.append(str(getattr(dev, "name", "CPU")))
        except Exception:
            enabled_names = ["CPU"]
        scene.cycles.device = "CPU"

    # Configure denoiser (OIDN default everywhere; optional OPTIX on NVIDIA OptiX).
    active_denoiser = denoiser.upper() if denoiser else "OIDN"
    scene.cycles.use_denoising = True
    if active_denoiser == "OPTIX" and target_backend == "OPTIX":
        scene.cycles.denoiser = "OPTIX"
    else:
        active_denoiser = "OPENIMAGEDENOISE"
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
        if hasattr(scene.cycles, "denoising_input_passes"):
            scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
        if hasattr(scene.cycles, "denoising_use_gpu"):
            scene.cycles.denoising_use_gpu = target_backend in ("METAL", "OPTIX", "CUDA", "HIP", "ONEAPI")

    return {
        "backend": target_backend,
        "devices": enabled_names,
        "hiprt_enabled": hiprt_enabled,
        "denoiser": active_denoiser,
    }
