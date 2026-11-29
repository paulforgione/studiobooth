"""Version-aware compatibility shims for Blender 4.2 through 5.x."""

from __future__ import annotations

from typing import Any


def blender_version_tuple(bpy_module: Any) -> tuple[int, int, int]:
    """Return (major, minor, patch) for the active Blender runtime."""
    ver = getattr(bpy_module.app, "version", (4, 2, 0))
    return (int(ver[0]), int(ver[1]), int(ver[2]))


def set_bsdf_input(bsdf_node: Any, value: Any, *candidate_names: str) -> bool:
    """Set the first matching input socket on a Principled BSDF across Blender 4.x/5.x."""
    for name in candidate_names:
        sock = bsdf_node.inputs.get(name)
        if sock is not None:
            sock.default_value = value
            return True
    return False


def get_bsdf_input(bsdf_node: Any, *candidate_names: str) -> Any:
    """Return the first matching input socket on a Principled BSDF across Blender 4.x/5.x."""
    for name in candidate_names:
        sock = bsdf_node.inputs.get(name)
        if sock is not None:
            return sock
    return None


def configure_hiprt(cycles_prefs: Any, bpy_module: Any) -> bool:
    """Enable AMD HIP-RT hardware ray tracing when supported (Blender 5.0+)."""
    major, minor, _ = blender_version_tuple(bpy_module)
    if (major, minor) >= (5, 0) and hasattr(cycles_prefs, "use_hiprt"):
        try:
            cycles_prefs.use_hiprt = True
            return True
        except Exception:
            return False
    return False


def configure_view_layer_passes(view_layer: Any, enable_compositing: bool) -> None:
    """Enable Cycles compositing passes safely across Blender 4.2-5.x."""
    pass_flags = (
        "use_pass_combined",
        "use_pass_shadow_catcher",
        "use_pass_ambient_occlusion",
        "use_pass_mist",
        "use_pass_cryptomatte_object",
        "use_pass_cryptomatte_material",
    )
    for attr in pass_flags:
        if hasattr(view_layer, attr):
            setattr(view_layer, attr, enable_compositing or attr == "use_pass_combined")
    if enable_compositing and hasattr(view_layer, "pass_cryptomatte_depth"):
        view_layer.pass_cryptomatte_depth = 6


def ensure_compositor_tree(scene: Any, bpy_module: Any) -> Any:
    """Enable compositor and return its node tree across Blender 4.x and 5.x."""
    if hasattr(scene, "use_nodes"):
        scene.use_nodes = True
    tree = getattr(scene, "node_tree", None)
    if tree is None and hasattr(scene, "compositing_node_group"):
        if scene.compositing_node_group is None:
            scene.compositing_node_group = bpy_module.data.node_groups.new(
                "StudioBoothCompositor", "CompositorNodeTree"
            )
        tree = scene.compositing_node_group
    return tree


def add_file_output_slot(file_output_node: Any, slot_name: str) -> Any:
    """Create a new input slot on CompositorNodeOutputFile across Blender 4.x/5.x."""
    if hasattr(file_output_node, "file_slots"):
        file_output_node.file_slots.new(slot_name)
        return file_output_node.inputs[-1]
    if hasattr(file_output_node, "file_output_items"):
        file_output_node.file_output_items.new("RGBA", slot_name)
        return file_output_node.inputs[-1]
    raise RuntimeError("Unsupported CompositorNodeOutputFile API in this Blender version")
