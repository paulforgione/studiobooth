"""Lighting Environment setup: 4 built-in presets + runtime Studio/custom HDRI loading."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

LIGHTING_COLLECTION_NAME = "StudioBoothLights"

BUILTIN_PRESETS = (
    {
        "id": "studio_softbox",
        "name": "Studio Softbox",
        "kind": "builtin_rig",
        "description": "Balanced three-point overhead and key softboxes modeled after tabletop photo booths.",
    },
    {
        "id": "warm_dawn",
        "name": "Warm Dawn",
        "kind": "builtin_sky",
        "description": "Low golden-hour sun with warm highlights and soft cool sky fill.",
    },
    {
        "id": "outdoor_piazza",
        "name": "Outdoor Piazza",
        "kind": "builtin_sky",
        "description": "Crisp midday outdoor sunlight with bright natural sky bounce.",
    },
    {
        "id": "dramatic_rim",
        "name": "Dramatic Rim",
        "kind": "builtin_rig",
        "description": "High-contrast hero rim lighting with cool fill for sleek silhouettes and metallic accents.",
    },
)


def _clear_lights_collection(bpy_module: Any, scene: Any) -> Any:
    old = bpy_module.data.collections.get(LIGHTING_COLLECTION_NAME)
    if old is not None:
        for obj in list(old.objects):
            data = obj.data
            bpy_module.data.objects.remove(obj, do_unlink=True)
            if data is not None and data.users == 0:
                bpy_module.data.lights.remove(data)
        bpy_module.data.collections.remove(old)

    coll = bpy_module.data.collections.new(LIGHTING_COLLECTION_NAME)
    scene.collection.children.link(coll)
    return coll


def _add_area_light(
    bpy_module: Any,
    coll: Any,
    name: str,
    location: tuple[float, float, float],
    target: tuple[float, float, float],
    energy: float,
    size_x: float,
    size_y: float,
    color: tuple[float, float, float],
    rotation_z_rad: float,
) -> Any:
    from mathutils import Matrix, Vector

    light_data = bpy_module.data.lights.new(name=name, type="AREA")
    light_data.shape = "RECTANGLE"
    light_data.size = size_x
    light_data.size_y = size_y
    light_data.energy = energy
    light_data.color = color
    if hasattr(light_data, "spread"):
        light_data.spread = math.radians(105.0)

    obj = bpy_module.data.objects.new(name=name, object_data=light_data)
    coll.objects.link(obj)

    rot_z = Matrix.Rotation(rotation_z_rad, 3, "Z")
    tgt = Vector(target)
    rel = rot_z @ (Vector(location) - tgt)
    pos = tgt + rel
    obj.location = pos

    direction = tgt - pos
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return obj


def _ensure_world(bpy_module: Any, scene: Any) -> Any:
    if scene.world is None:
        scene.world = bpy_module.data.worlds.new("StudioBoothWorld")
    world = scene.world
    world.use_nodes = True
    return world


def apply_lighting(
    bpy_module: Any,
    scene: Any,
    lighting_cfg: dict[str, Any],
    bbox_min: list[float],
    bbox_max: list[float],
    background_cfg: dict[str, Any] | None = None,
) -> None:
    """Configure World shader and/or procedural studio area lights for the active Stage."""
    coll = _clear_lights_collection(bpy_module, scene)
    world = _ensure_world(bpy_module, scene)
    nt = world.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    preset_id = str(lighting_cfg.get("preset_id", "studio_softbox"))
    hdri_path = lighting_cfg.get("hdri_path")
    rotation_deg = float(lighting_cfg.get("rotation_deg", 0.0))
    exposure = float(lighting_cfg.get("exposure", 1.0))
    rot_rad = math.radians(rotation_deg)

    # Model scale & target center
    cx = (bbox_min[0] + bbox_max[0]) * 0.5
    cy = (bbox_min[1] + bbox_max[1]) * 0.5
    cz = (bbox_min[2] + bbox_max[2]) * 0.5
    dx = max(0.05, bbox_max[0] - bbox_min[0])
    dy = max(0.05, bbox_max[1] - bbox_min[1])
    dz = max(0.05, bbox_max[2] - bbox_min[2])
    radius = max(0.12, math.sqrt(dx * dx + dy * dy + dz * dz) * 0.5)
    target = (cx, cy, cz)

    out = nodes.new("ShaderNodeOutputWorld")
    out.location = (650, 0)

    env_bg = nodes.new("ShaderNodeBackground")
    env_bg.location = (180, 120)

    # Support solid background color seen directly by the camera without altering HDRI/rig lighting!
    bg_mode = str((background_cfg or {}).get("mode", "seamless")).lower()
    bg_color = (background_cfg or {}).get("color", [0.92, 0.93, 0.95])
    if bg_mode == "solid":
        lp = nodes.new("ShaderNodeLightPath")
        lp.location = (180, -180)
        cam_bg = nodes.new("ShaderNodeBackground")
        cam_bg.location = (180, -40)
        cam_bg.inputs["Color"].default_value = (
            float(bg_color[0]),
            float(bg_color[1]),
            float(bg_color[2]),
            1.0,
        )
        cam_bg.inputs["Strength"].default_value = 1.0
        mix_sh = nodes.new("ShaderNodeMixShader")
        mix_sh.location = (430, 40)
        links.new(lp.outputs["Is Camera Ray"], mix_sh.inputs["Fac"])
        links.new(env_bg.outputs["Background"], mix_sh.inputs[1])
        links.new(cam_bg.outputs["Background"], mix_sh.inputs[2])
        links.new(mix_sh.outputs["Shader"], out.inputs["Surface"])
    else:
        links.new(env_bg.outputs["Background"], out.inputs["Surface"])

    # 1. Explicit HDRI path (Studio local .hdr or custom user .hdr/.exr)
    if hdri_path and Path(str(hdri_path)).is_file():
        tc = nodes.new("ShaderNodeTexCoord")
        tc.location = (-520, 120)
        mapping = nodes.new("ShaderNodeMapping")
        mapping.location = (-320, 120)
        mapping.inputs["Rotation"].default_value = (0.0, 0.0, rot_rad)
        links.new(tc.outputs["Generated"], mapping.inputs["Vector"])

        env_tex = nodes.new("ShaderNodeTexEnvironment")
        env_tex.location = (-80, 120)
        env_tex.image = bpy_module.data.images.load(str(hdri_path), check_existing=True)
        links.new(mapping.outputs["Vector"], env_tex.inputs["Vector"])
        links.new(env_tex.outputs["Color"], env_bg.inputs["Color"])
        env_bg.inputs["Strength"].default_value = max(0.05, exposure)
        return

    # 2. Built-in procedural Nishita skies (Warm Dawn & Outdoor Piazza)
    # Physical Nishita solar irradiance is ~10-20x brighter than standard Cycles studio lights;
    # scale world strength and sun_intensity to match tabletop AgX exposure at 1.0x.
    if preset_id in ("warm_dawn", "outdoor_piazza"):
        sky = nodes.new("ShaderNodeTexSky")
        sky.location = (-120, 120)
        sky.sky_type = "NISHITA"
        sky.sun_disc = True
        if preset_id == "warm_dawn":
            sky.sun_elevation = math.radians(18.0)
            sky.sun_rotation = rot_rad + math.radians(225.0)
            if hasattr(sky, "sun_size"):
                sky.sun_size = math.radians(2.4)
            if hasattr(sky, "sun_intensity"):
                sky.sun_intensity = 0.85
            sky.air_density = 1.8
            sky.dust_density = 2.0
            sky.ozone_density = 1.2
            env_bg.inputs["Strength"].default_value = max(0.005, exposure * 0.16)
        else:
            sky.sun_elevation = math.radians(44.0)
            sky.sun_rotation = rot_rad + math.radians(200.0)
            if hasattr(sky, "sun_size"):
                sky.sun_size = math.radians(1.8)
            if hasattr(sky, "sun_intensity"):
                sky.sun_intensity = 0.65
            sky.air_density = 1.0
            sky.dust_density = 0.7
            sky.ozone_density = 1.0
            env_bg.inputs["Strength"].default_value = max(0.005, exposure * 0.068)
        links.new(sky.outputs["Color"], env_bg.inputs["Color"])
        return

    # 3. Built-in procedural studio rigs (Studio Softbox & Dramatic Rim)
    # Calibrated in physical watts for Blender Cycles AgX at 1.0 exposure (~0.1-1.0m tabletop scale).
    scale_energy = (radius / 0.25) ** 2 * max(0.05, exposure)
    if preset_id == "dramatic_rim":
        env_bg.inputs["Color"].default_value = (0.02, 0.025, 0.035, 1.0)
        env_bg.inputs["Strength"].default_value = 0.22 * max(0.05, exposure)

        # Crisp back-right rim light
        _add_area_light(
            bpy_module,
            coll,
            "SB_RimLight",
            (cx + radius * 2.2, cy + radius * 2.6, cz + radius * 1.9),
            target,
            energy=7.5 * scale_energy,
            size_x=radius * 2.2,
            size_y=radius * 0.9,
            color=(0.82, 0.90, 1.0),
            rotation_z_rad=rot_rad,
        )
        # Sculpted front-left warm key
        _add_area_light(
            bpy_module,
            coll,
            "SB_DramaticKey",
            (cx - radius * 2.5, cy - radius * 1.6, cz + radius * 1.8),
            target,
            energy=5.0 * scale_energy,
            size_x=radius * 1.4,
            size_y=radius * 1.4,
            color=(1.0, 0.93, 0.85),
            rotation_z_rad=rot_rad,
        )
        # Subtle under-fill to preserve brick detail
        _add_area_light(
            bpy_module,
            coll,
            "SB_SubtleFill",
            (cx + radius * 2.0, cy - radius * 2.4, cz + radius * 0.6),
            target,
            energy=1.1 * scale_energy,
            size_x=radius * 2.6,
            size_y=radius * 1.8,
            color=(0.78, 0.84, 0.96),
            rotation_z_rad=rot_rad,
        )
    else:
        # Default: Studio Softbox (balanced tabletop photo-booth lighting)
        env_bg.inputs["Color"].default_value = (0.24, 0.25, 0.27, 1.0)
        env_bg.inputs["Strength"].default_value = 0.25 * max(0.05, exposure)

        # Large overhead diffused softbox
        _add_area_light(
            bpy_module,
            coll,
            "SB_TopSoftbox",
            (cx, cy - radius * 0.4, cz + radius * 3.1),
            target,
            energy=4.2 * scale_energy,
            size_x=radius * 3.6,
            size_y=radius * 3.0,
            color=(1.0, 0.99, 0.98),
            rotation_z_rad=rot_rad,
        )
        # Primary front-right key softbox
        _add_area_light(
            bpy_module,
            coll,
            "SB_KeySoftbox",
            (cx + radius * 2.6, cy - radius * 2.4, cz + radius * 2.0),
            target,
            energy=5.8 * scale_energy,
            size_x=radius * 2.2,
            size_y=radius * 1.8,
            color=(1.0, 0.97, 0.93),
            rotation_z_rad=rot_rad,
        )
        # Cool-neutral left fill card
        _add_area_light(
            bpy_module,
            coll,
            "SB_FillSoftbox",
            (cx - radius * 2.8, cy - radius * 1.6, cz + radius * 1.4),
            target,
            energy=1.8 * scale_energy,
            size_x=radius * 2.8,
            size_y=radius * 2.2,
            color=(0.91, 0.95, 1.0),
            rotation_z_rad=rot_rad,
        )
        # Gentle rear separation rim
        _add_area_light(
            bpy_module,
            coll,
            "SB_BackRim",
            (cx - radius * 1.2, cy + radius * 2.8, cz + radius * 2.1),
            target,
            energy=2.0 * scale_energy,
            size_x=radius * 2.5,
            size_y=radius * 1.2,
            color=(1.0, 0.99, 0.96),
            rotation_z_rad=rot_rad,
        )
