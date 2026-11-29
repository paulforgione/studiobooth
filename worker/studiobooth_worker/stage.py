"""Camera framing, model.lxfml camera conversion, floor/backdrop staging, and DOF raycast."""

from __future__ import annotations

import math
from typing import Any

STAGE_COLLECTION_NAME = "StudioBoothStage"


def lxfml_camera_to_spherical(
    transformation: list[float],
    distance_cm: float,
    fov_deg: float,
    orthographic: bool,
    root_offset: list[float],
) -> dict[str, Any]:
    """Convert a BrickLink Studio model.lxfml camera matrix into our spherical orbit representation.

    In LDD/Studio LXFML, units are centimeters (1 cm = 0.01 m) with Y-up and +Z pointing back
    toward the camera (standard OpenGL right-handed camera basis).
    Transformation stores 12 floats: 3x3 rotation rows + (tx, ty, tz) in cm.
    """
    if len(transformation) != 12:
        return {}

    # Convert LDD (x, y_up, z_out) in cm -> Blender (X=x, Y=-z, Z=y) in meters,
    # then apply root_offset that centered & grounded ModelRoot.
    tx = transformation[9] * 0.01 + root_offset[0]
    ty = -transformation[11] * 0.01 + root_offset[1]
    tz = transformation[10] * 0.01 + root_offset[2]

    # Forward direction in OpenGL camera space is -Z_cam = -(r02, r12, r22)
    # Using column/row convention verified against Studio's Banana.io model.lxfml:
    # column 2 (indices 2, 5, 8) or row 2 (indices 6, 7, 8) points from target to camera.
    back_ldd = (transformation[6], transformation[7], transformation[8])
    bx, by, bz = back_ldd[0], -back_ldd[2], back_ldd[1]
    blen = math.sqrt(bx * bx + by * by + bz * bz) or 1.0
    bx, by, bz = bx / blen, by / blen, bz / blen

    dist_m = max(0.05, distance_cm * 0.01)
    # Target lies dist_m in front of camera (along -back)
    target = [tx - bx * dist_m, ty - by * dist_m, tz - bz * dist_m]

    azimuth_deg = math.degrees(math.atan2(by, bx))
    elevation_deg = math.degrees(math.asin(max(-0.999, min(0.999, bz))))

    # Convert vertical FOV to 36mm full-frame focal length (24mm sensor height)
    fov_rad = math.radians(max(5.0, min(120.0, fov_deg)))
    focal_mm = 12.0 / math.tan(fov_rad * 0.5)
    focal_mm = max(14.0, min(200.0, focal_mm))

    return {
        "target": target,
        "distance": dist_m,
        "azimuth_deg": azimuth_deg,
        "elevation_deg": elevation_deg,
        "focal_length_mm": round(focal_mm, 1),
        "orthographic": orthographic,
    }


def compute_auto_fit_camera(
    bbox_min: list[float],
    bbox_max: list[float],
    focal_length_mm: float = 50.0,
    aspect: float = 16.0 / 9.0,
) -> dict[str, Any]:
    """Compute a classic 3/4 tabletop studio camera framing the model's bounding box."""
    cx = (bbox_min[0] + bbox_max[0]) * 0.5
    cy = (bbox_min[1] + bbox_max[1]) * 0.5
    cz = (bbox_min[2] + bbox_max[2]) * 0.5
    dx = max(0.02, bbox_max[0] - bbox_min[0])
    dy = max(0.02, bbox_max[1] - bbox_min[1])
    dz = max(0.02, bbox_max[2] - bbox_min[2])
    radius = math.sqrt(dx * dx + dy * dy + dz * dz) * 0.5

    # Sensor 36mm x 24mm (horizontal fit if aspect < 1 else vertical fit)
    sensor_h = 24.0
    sensor_w = sensor_h * max(0.5, aspect)
    v_fov = 2.0 * math.atan(sensor_h / (2.0 * focal_length_mm))
    h_fov = 2.0 * math.atan(sensor_w / (2.0 * focal_length_mm))
    limiting_fov = min(v_fov, h_fov)
    distance = (radius / math.sin(limiting_fov * 0.5)) * 1.18

    return {
        "target": [cx, cy, cz],
        "distance": max(0.08, distance),
        "azimuth_deg": -52.0,
        "elevation_deg": 24.0,
        "focal_length_mm": focal_length_mm,
        "orthographic": False,
    }


def _ensure_stage_collection(bpy_module: Any, scene: Any) -> Any:
    coll = bpy_module.data.collections.get(STAGE_COLLECTION_NAME)
    if coll is None:
        coll = bpy_module.data.collections.new(STAGE_COLLECTION_NAME)
        scene.collection.children.link(coll)
    return coll


def apply_camera(
    bpy_module: Any,
    scene: Any,
    camera_cfg: dict[str, Any],
    bbox_min: list[float],
    bbox_max: list[float],
) -> Any:
    """Create or update the active Studio Booth camera from spherical orbit + DOF settings."""
    from mathutils import Vector

    coll = _ensure_stage_collection(bpy_module, scene)
    cam_obj = bpy_module.data.objects.get("SB_Camera")
    if cam_obj is None:
        cam_data = bpy_module.data.cameras.new("SB_Camera")
        cam_obj = bpy_module.data.objects.new("SB_Camera", cam_data)
        coll.objects.link(cam_obj)
    scene.camera = cam_obj
    cam_data = cam_obj.data

    res_x = max(1, int(scene.render.resolution_x))
    res_y = max(1, int(scene.render.resolution_y))
    aspect = res_x / res_y

    if not camera_cfg or camera_cfg.get("auto_fit"):
        auto = compute_auto_fit_camera(
            bbox_min,
            bbox_max,
            focal_length_mm=float(camera_cfg.get("focal_length_mm", 50.0)),
            aspect=aspect,
        )
        target = auto["target"]
        distance = auto["distance"]
        azimuth_deg = auto["azimuth_deg"]
        elevation_deg = auto["elevation_deg"]
    else:
        target = camera_cfg.get("target") or [
            (bbox_min[0] + bbox_max[0]) * 0.5,
            (bbox_min[1] + bbox_max[1]) * 0.5,
            (bbox_min[2] + bbox_max[2]) * 0.5,
        ]
        distance = max(0.03, float(camera_cfg.get("distance", 0.5)))
        azimuth_deg = float(camera_cfg.get("azimuth_deg", -52.0))
        elevation_deg = max(-88.0, min(88.0, float(camera_cfg.get("elevation_deg", 24.0))))

    az = math.radians(azimuth_deg)
    el = math.radians(elevation_deg)
    tgt_vec = Vector((float(target[0]), float(target[1]), float(target[2])))
    offset = Vector(
        (
            distance * math.cos(el) * math.cos(az),
            distance * math.cos(el) * math.sin(az),
            distance * math.sin(el),
        )
    )
    cam_obj.location = tgt_vec + offset
    direction = tgt_vec - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    cam_data.sensor_fit = "AUTO"
    cam_data.sensor_width = 36.0
    cam_data.clip_start = 0.002
    cam_data.clip_end = 100.0

    ortho = bool(camera_cfg.get("orthographic", False))
    cam_data.type = "ORTHO" if ortho else "PERSP"
    focal_mm = max(12.0, min(250.0, float(camera_cfg.get("focal_length_mm", 50.0))))
    cam_data.lens = focal_mm
    if ortho:
        cam_data.ortho_scale = distance * (36.0 / focal_mm) * 0.85

    # Depth of Field
    dof_enabled = bool(camera_cfg.get("dof_enabled", False))
    cam_data.dof.use_dof = dof_enabled
    if dof_enabled:
        focus_dist = float(camera_cfg.get("focus_distance", distance))
        cam_data.dof.focus_distance = max(0.01, focus_dist)
        cam_data.dof.aperture_fstop = max(1.0, min(32.0, float(camera_cfg.get("aperture_fstop", 4.0))))

    # Hide ground/backdrop from direct camera rays when orbiting beneath Z = 0 for underside shots
    cam_above_ground = cam_obj.location.z >= 0.0
    for ground_name in ("SB_FloorPlane", "SB_InfinityCurve"):
        ground_obj = bpy_module.data.objects.get(ground_name)
        if ground_obj is not None:
            ground_obj.visible_camera = cam_above_ground

    return cam_obj


def apply_floor_and_backdrop(
    bpy_module: Any,
    scene: Any,
    bg_cfg: dict[str, Any],
    bbox_min: list[float],
    bbox_max: list[float],
) -> None:
    """Configure Transparent/Solid/Seamless Infinity Curve background and Shadow Catcher floor."""
    from mathutils import Vector

    coll = _ensure_stage_collection(bpy_module, scene)

    # Remove old floor/backdrop geometry cleanly
    for name in ("SB_FloorPlane", "SB_InfinityCurve"):
        old = bpy_module.data.objects.get(name)
        if old is not None:
            mesh = old.data
            bpy_module.data.objects.remove(old, do_unlink=True)
            if mesh is not None and mesh.users == 0:
                bpy_module.data.meshes.remove(mesh)

    mode = str(bg_cfg.get("mode", "seamless")).lower()  # transparent | solid | seamless
    shadow_catcher = bool(bg_cfg.get("shadow_catcher", True))
    floor_roughness = max(0.02, min(1.0, float(bg_cfg.get("floor_roughness", 0.35))))
    color = bg_cfg.get("color", [0.92, 0.93, 0.95])
    # Convert UI sRGB backdrop color to linear space so whites don't blow out under Cycles AgX
    def _lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    bg_rgb = (_lin(float(color[0])) * 0.72, _lin(float(color[1])) * 0.72, _lin(float(color[2])) * 0.72, 1.0)

    scene.render.film_transparent = mode == "transparent"

    dx = max(0.1, bbox_max[0] - bbox_min[0])
    dy = max(0.1, bbox_max[1] - bbox_min[1])
    dz = max(0.1, bbox_max[2] - bbox_min[2])
    span = max(dx, dy, dz) * 14.0

    # Create floor material
    mat_name = "SB_StageFloorMat"
    floor_mat = bpy_module.data.materials.get(mat_name)
    if floor_mat is None:
        floor_mat = bpy_module.data.materials.new(mat_name)
        floor_mat.use_nodes = True
    nt = floor_mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = bg_rgb
    bsdf.inputs["Roughness"].default_value = floor_roughness
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if mode == "seamless":
        # Build a smooth cyclorama infinity curve oriented behind the camera (+Y wall)
        mesh = bpy_module.data.meshes.new("SB_InfinityCurveMesh")
        half_w = span * 0.65
        front_y = -span * 0.6
        curve_start_y = max(dx, dy) * 1.4
        curve_r = max(dx, dy, dz) * 1.8
        wall_h = span * 0.75

        profile: list[tuple[float, float]] = [(front_y, 0.0)]
        steps = 16
        for k in range(steps + 1):
            theta = (math.pi * 0.5) * (k / steps)
            py = curve_start_y + math.sin(theta) * curve_r
            pz = curve_r - math.cos(theta) * curve_r
            profile.append((py, pz))
        profile.append((curve_start_y + curve_r, curve_r + wall_h))

        verts: list[tuple[float, float, float]] = []
        faces: list[tuple[int, int, int, int]] = []
        for py, pz in profile:
            verts.append((-half_w, py, pz))
            verts.append((half_w, py, pz))
        for k in range(len(profile) - 1):
            i0 = k * 2
            faces.append((i0, i0 + 1, i0 + 3, i0 + 2))

        mesh.from_pydata(verts, [], faces)
        for poly in mesh.polygons:
            poly.use_smooth = True
        mesh.materials.append(floor_mat)

        obj = bpy_module.data.objects.new("SB_InfinityCurve", mesh)
        obj.location = Vector((0.0, 0.0, -0.0001))
        coll.objects.link(obj)
        obj.is_shadow_catcher = False
        return

    # Transparent or Solid mode: optional Shadow Catcher / reflective floor plane
    if shadow_catcher or floor_roughness < 0.99:
        mesh = bpy_module.data.meshes.new("SB_FloorPlaneMesh")
        hs = span * 0.5
        mesh.from_pydata(
            [(-hs, -hs, 0.0), (hs, -hs, 0.0), (hs, hs, 0.0), (-hs, hs, 0.0)],
            [],
            [(0, 1, 2, 3)],
        )
        mesh.materials.append(floor_mat)
        obj = bpy_module.data.objects.new("SB_FloorPlane", mesh)
        obj.location = Vector((0.0, 0.0, -0.0001))
        coll.objects.link(obj)
        obj.is_shadow_catcher = shadow_catcher


def raycast_focus_from_uv(
    bpy_module: Any,
    scene: Any,
    u: float,
    v: float,
) -> dict[str, Any]:
    """Cast a ray from the active camera through normalized viewport coords (u, v) in [0, 1].

    u=0 is left, u=1 is right; v=0 is top, v=1 is bottom (standard screen/canvas coords).
    """
    from mathutils import Vector

    cam_obj = scene.camera
    if cam_obj is None:
        return {"hit": False, "reason": "no_camera"}

    depsgraph = bpy_module.context.evaluated_depsgraph_get()
    # Camera frame corners in local camera space: [top_right, bottom_right, bottom_left, top_left]
    frame = cam_obj.data.view_frame(scene=scene)
    tr, br, bl, tl = [cam_obj.matrix_world @ corner for corner in frame]

    top = tl.lerp(tr, max(0.0, min(1.0, u)))
    bottom = bl.lerp(br, max(0.0, min(1.0, u)))
    target_pt = top.lerp(bottom, max(0.0, min(1.0, v)))

    if cam_obj.data.type == "ORTHO":
        direction = (cam_obj.matrix_world.to_quaternion() @ Vector((0.0, 0.0, -1.0))).normalized()
        origin = target_pt - direction * 5.0
    else:
        origin = cam_obj.matrix_world.translation
        direction = (target_pt - origin).normalized()

    # Temporarily hide floor/backdrop so click-to-focus hits bricks, not the shadow catcher.
    hidden: list[tuple[Any, bool]] = []
    for name in ("SB_FloorPlane", "SB_InfinityCurve"):
        obj = bpy_module.data.objects.get(name)
        if obj is not None:
            hidden.append((obj, obj.hide_viewport))
            obj.hide_viewport = True

    try:
        depsgraph.update()
        hit, location, _normal, _idx, hit_obj, _mat = scene.ray_cast(depsgraph, origin, direction)
    finally:
        for obj, prev in hidden:
            obj.hide_viewport = prev

    if not hit or hit_obj is None:
        return {"hit": False, "reason": "background"}

    cam_forward = (cam_obj.matrix_world.to_quaternion() @ Vector((0.0, 0.0, -1.0))).normalized()
    dist = (location - cam_obj.matrix_world.translation).dot(cam_forward)
    dist = max(0.01, float(dist))

    return {
        "hit": True,
        "distance": round(dist, 5),
        "part_name": hit_obj.name,
        "world_pos": [round(location.x, 5), round(location.y, 5), round(location.z, 5)],
    }
