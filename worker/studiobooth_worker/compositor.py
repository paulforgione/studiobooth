"""Output format and Multi-Layer OpenEXR / Photoshop-ready PNG pass compositor."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from .compat import add_file_output_slot, configure_view_layer_passes, ensure_compositor_tree


def configure_output_and_compositor(
    bpy_module: Any,
    scene: Any,
    output_path: str | Path,
    output_cfg: dict[str, Any],
    bbox_min: list[float],
    bbox_max: list[float],
) -> list[str]:
    """Configure primary render output format and optional multi-pass EXR / split PNG layers.

    Returns the list of expected primary/auxiliary output paths.
    """
    out_p = Path(output_path)
    out_p.parent.mkdir(parents=True, exist_ok=True)

    fmt = str(output_cfg.get("format", "png8")).lower()  # png8 | png16 | jpeg | exr_multilayer
    export_png_layers = bool(output_cfg.get("export_png_layers", False))
    needs_passes = (fmt == "exr_multilayer") or export_png_layers

    view_layer = scene.view_layers[0]
    configure_view_layer_passes(view_layer, enable_compositing=needs_passes)

    # Configure Mist/Depth pass range cleanly around the Model bounding box
    if needs_passes and hasattr(scene.world, "mist_settings"):
        dx = bbox_max[0] - bbox_min[0]
        dy = bbox_max[1] - bbox_min[1]
        dz = bbox_max[2] - bbox_min[2]
        diag = max(0.1, (dx * dx + dy * dy + dz * dz) ** 0.5)
        cam_dist = 0.5
        if scene.camera is not None:
            cam_dist = max(0.05, float(scene.camera.location.length))
        scene.world.mist_settings.start = max(0.01, cam_dist - diag)
        scene.world.mist_settings.depth = max(0.1, diag * 2.5)
        scene.world.mist_settings.falloff = "LINEAR"

    img_settings = scene.render.image_settings
    scene.render.filepath = str(out_p)
    scene.render.use_file_extension = False

    if fmt == "jpeg":
        img_settings.file_format = "JPEG"
        img_settings.color_mode = "RGB"
        img_settings.quality = 95
    elif fmt == "png16":
        img_settings.file_format = "PNG"
        img_settings.color_mode = "RGBA"
        img_settings.color_depth = "16"
        img_settings.compression = 15
    elif fmt == "exr_multilayer":
        img_settings.file_format = "OPEN_EXR_MULTILAYER"
        img_settings.color_mode = "RGBA"
        img_settings.color_depth = "16"
        img_settings.exr_codec = "ZIP"
    else:
        # Default: PNG 8-bit RGBA
        img_settings.file_format = "PNG"
        img_settings.color_mode = "RGBA"
        img_settings.color_depth = "8"
        img_settings.compression = 15

    expected_outputs = [str(out_p)]

    # Clear or build compositor graph for optional Photoshop-ready PNG layers
    if not export_png_layers:
        if hasattr(scene, "use_nodes"):
            scene.use_nodes = False
        return expected_outputs

    tree = ensure_compositor_tree(scene, bpy_module)
    if tree is None:
        return expected_outputs

    nodes = tree.nodes
    links = tree.links
    nodes.clear()

    rl = nodes.new("CompositorNodeRLayers")
    rl.location = (-300, 0)

    comp = nodes.new("CompositorNodeComposite")
    comp.location = (350, 200)
    links.new(rl.outputs["Image"], comp.inputs["Image"])

    layers_dir = out_p.parent / f"{out_p.stem}_layers"
    layers_dir.mkdir(parents=True, exist_ok=True)

    file_out = nodes.new("CompositorNodeOutputFile")
    file_out.location = (350, -120)
    file_out.base_path = str(layers_dir)
    file_out.format.file_format = "PNG"
    file_out.format.color_mode = "RGBA"
    file_out.format.color_depth = "16"

    # Reset default slot
    if hasattr(file_out, "file_slots"):
        file_out.file_slots.clear()
    elif hasattr(file_out, "file_output_items"):
        file_out.file_output_items.clear()

    pass_map = [
        ("beauty_", "Image"),
        ("shadow_catcher_", "Shadow Catcher"),
        ("ambient_occlusion_", "AO"),
        ("depth_", "Mist"),
        ("cryptomatte_object_", "CryptoObject00"),
        ("cryptomatte_material_", "CryptoMaterial00"),
    ]

    for prefix, rl_socket_name in pass_map:
        src_sock = rl.outputs.get(rl_socket_name)
        if src_sock is None:
            continue
        dst_sock = add_file_output_slot(file_out, prefix)
        links.new(src_sock, dst_sock)
        expected_outputs.append(str(layers_dir / f"{prefix.rstrip('_')}.png"))

    return expected_outputs


def finalize_split_png_layers(output_path: str | Path) -> list[str]:
    """Normalize Blender's frame-numbered compositor outputs (e.g. beauty_0001) to clean .png files."""
    out_p = Path(output_path)
    layers_dir = out_p.parent / f"{out_p.stem}_layers"
    if not layers_dir.is_dir():
        return []
    finalized: list[str] = []
    for entry in sorted(layers_dir.iterdir()):
        if not entry.is_file():
            continue
        name = entry.name
        # Strip Blender's _0001 or _0001.png suffix into clean <pass>.png
        stem = name
        if stem.lower().endswith(".png"):
            stem = stem[:-4]
        if stem.endswith("_0001"):
            stem = stem[:-5]
        clean_path = layers_dir / f"{stem}.png"
        if entry != clean_path:
            entry.replace(clean_path)
        finalized.append(str(clean_path))
    return finalized
