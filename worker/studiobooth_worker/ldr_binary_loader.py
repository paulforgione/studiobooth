"""Zero-copy NumPy + Blender `foreach_set` loader for Rust `ldr_tools` `.sbscene` bundles.

Consumes the pre-welded, Type-2-edge-split geometry generated in parallel by `ldr_tools`
in Rust and instantiates linked Blender meshes with:
- Smooth shading across welded curved surfaces + crisp hard edges along LDraw Type 2 lines
- Authentic LEGO grainy matte slope face attributes (`ldr_is_stud`, `ldr_normals`)
- Full `PE_TEX_INFO` UV projection & decal PNG materials
- Shared mesh datablocks per `(part_id, color_code)` for 10,000+ brick performance
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np

from .colors import ColorRegistry


def _read_slice(buf: memoryview, spec: dict[str, Any], dtype: Any) -> np.ndarray:
    offset = int(spec["offset"])
    count = int(spec["len"])
    if count == 0:
        return np.empty(0, dtype=dtype)
    itemsize = np.dtype(dtype).itemsize
    return np.frombuffer(buf[offset : offset + count * itemsize], dtype=dtype)


def _apply_crease_preserving_subdivision(
    bpy_module: Any,
    mesh: Any,
    is_face_stud: np.ndarray,
) -> Any:
    """Smooth faceted curved LDraw surfaces with crease-preserving OpenSubdiv Catmull-Clark.

    - Leaves flat rectangular bricks/plates/tiles 100% untouched (fast zero-overhead skip).
    - Separates molded studs (`is_face_stud == 1`, already 48-sided via `p/48/`) so `LEGO`
      stud lettering is never softened or bloated.
    - Welds Type-2 split seams and tags all hard/material/boundary edges with `crease = 1.0`
      + `sharp_edge = True`, pinning sharp corners (`crease_vert = 1.0`) while letting gentle
      curved silhouette chains interpolate smoothly as cubic B-splines.
    """
    import bmesh

    n_polys = len(mesh.polygons)
    if n_polys == 0:
        return mesh

    has_stud_mask = is_face_stud.size == n_polys and bool(np.any(is_face_stud > 0))
    n_body_faces = int(np.count_nonzero(is_face_stud == 0)) if has_stud_mask else n_polys
    if n_body_faces == 0 or n_body_faces > 2800:
        return mesh

    try:
        bm_full = bmesh.new()
        bm_full.from_mesh(mesh)
        bm_full.faces.ensure_lookup_table()
        bm_full.edges.ensure_lookup_table()

        stud_mesh = None
        if has_stud_mask:
            # Clone stud faces into a separate untouched mesh, remove them from bm_body
            bm_stud = bm_full.copy()
            bm_stud.faces.ensure_lookup_table()
            non_stud_faces = [f for i, f in enumerate(bm_stud.faces) if i < n_polys and is_face_stud[i] == 0]
            if non_stud_faces:
                bmesh.ops.delete(bm_stud, geom=non_stud_faces, context="FACES")
            stud_mesh = bpy_module.data.meshes.new(name=f"{mesh.name}_studs_tmp")
            for mat in mesh.materials:
                stud_mesh.materials.append(mat)
            bm_stud.to_mesh(stud_mesh)
            bm_stud.free()

            stud_faces_in_body = [f for i, f in enumerate(bm_full.faces) if i < n_polys and is_face_stud[i] != 0]
            if stud_faces_in_body:
                bmesh.ops.delete(bm_full, geom=stud_faces_in_body, context="FACES")
            bm_full.faces.ensure_lookup_table()
            bm_full.edges.ensure_lookup_table()

        # Fast check: only subdivide parts that genuinely contain curved smooth interior edges
        min_curve_rad = math.radians(1.5)
        max_curve_rad = math.radians(55.0)
        has_curved_interior = False
        for e in bm_full.edges:
            if len(e.link_faces) == 2:
                ang = e.calc_face_angle(0.0)
                if min_curve_rad < ang < max_curve_rad:
                    has_curved_interior = True
                    break

        if not has_curved_interior:
            bm_full.free()
            if stud_mesh is not None:
                bpy_module.data.meshes.remove(stud_mesh, do_unlink=True)
            return mesh

        # Record all LDraw Type-2 split edges, sharp folds, and material boundaries BEFORE welding
        sharp_angle_rad = math.radians(38.0)

        def _qpt(co: Any) -> tuple[int, int, int]:
            # LDU coordinates: 0.005 LDU (~0.002 mm) quantization matches Type-2 split seams cleanly
            return (round(co.x * 200.0), round(co.y * 200.0), round(co.z * 200.0))

        hard_pairs: set[tuple[tuple[int, int, int], tuple[int, int, int]]] = set()
        for e in bm_full.edges:
            is_hard_pre = (
                len(e.link_faces) != 2
                or e.calc_face_angle(0.0) >= sharp_angle_rad
                or e.link_faces[0].material_index != e.link_faces[1].material_index
            )
            if is_hard_pre:
                a, b = _qpt(e.verts[0].co), _qpt(e.verts[1].co)
                hard_pairs.add((a, b) if a <= b else (b, a))

        # Weld coincident Type-2 seam vertices (0.02 LDU = 0.008 mm)
        bmesh.ops.remove_doubles(bm_full, verts=bm_full.verts, dist=0.02)
        bm_full.edges.ensure_lookup_table()
        bm_full.verts.ensure_lookup_table()

        crease_edge = bm_full.edges.layers.float.get("crease_edge") or bm_full.edges.layers.float.new("crease_edge")
        crease_vert = bm_full.verts.layers.float.get("crease_vert") or bm_full.verts.layers.float.new("crease_vert")

        for e in bm_full.edges:
            a, b = _qpt(e.verts[0].co), _qpt(e.verts[1].co)
            key = (a, b) if a <= b else (b, a)
            is_hard = (
                key in hard_pairs
                or len(e.link_faces) != 2
                or e.calc_face_angle(0.0) >= sharp_angle_rad
                or e.link_faces[0].material_index != e.link_faces[1].material_index
            )
            if is_hard:
                e[crease_edge] = 1.0
                e.smooth = False
            else:
                e[crease_edge] = 0.0
                e.smooth = True

        # Pin exact brick corners while letting gentle curved silhouette chains curve smoothly
        corner_turn_rad = math.radians(142.0)
        for v in bm_full.verts:
            creased = [e for e in v.link_edges if e[crease_edge] > 0.5]
            if len(creased) >= 3:
                v[crease_vert] = 1.0
            elif len(creased) == 2:
                v1 = creased[0].other_vert(v).co - v.co
                v2 = creased[1].other_vert(v).co - v.co
                if v1.length > 1e-6 and v2.length > 1e-6 and v1.angle(v2) < corner_turn_rad:
                    v[crease_vert] = 1.0

        body_src = bpy_module.data.meshes.new(name=f"{mesh.name}_body_tmp")
        for mat in mesh.materials:
            body_src.materials.append(mat)
        bm_full.to_mesh(body_src)
        bm_full.free()
        body_src.polygons.foreach_set("use_smooth", np.ones(len(body_src.polygons), dtype=bool))
        body_src.update()

        # Adaptive Catmull-Clark level: 2 for low-poly curved slopes/arches, 1 for medium meshes
        levels = 2 if n_body_faces <= 350 else 1
        tmp_obj = bpy_module.data.objects.new(f"{mesh.name}_subsurf_tmp", body_src)
        bpy_module.context.scene.collection.objects.link(tmp_obj)
        mod = tmp_obj.modifiers.new("SB_Subsurf", "SUBSURF")
        mod.subdivision_type = "CATMULL_CLARK"
        mod.levels = levels
        mod.render_levels = levels
        mod.use_creases = True
        mod.uv_smooth = "PRESERVE_CORNERS"
        mod.boundary_smooth = "PRESERVE_CORNERS"

        deps = bpy_module.context.evaluated_depsgraph_get()
        eval_obj = tmp_obj.evaluated_get(deps)
        subdiv_mesh = bpy_module.data.meshes.new_from_object(
            eval_obj, preserve_all_data_layers=True, depsgraph=deps
        )
        bpy_module.data.objects.remove(tmp_obj, do_unlink=True)
        bpy_module.data.meshes.remove(body_src, do_unlink=True)

        if stud_mesh is not None and len(stud_mesh.polygons) > 0:
            bm_merge = bmesh.new()
            bm_merge.from_mesh(subdiv_mesh)
            bm_merge.from_mesh(stud_mesh)
            bm_merge.to_mesh(subdiv_mesh)
            bm_merge.free()
            bpy_module.data.meshes.remove(stud_mesh, do_unlink=True)
        elif stud_mesh is not None:
            bpy_module.data.meshes.remove(stud_mesh, do_unlink=True)

        subdiv_mesh.name = mesh.name
        subdiv_mesh.validate(verbose=False)
        subdiv_mesh.update()
        bpy_module.data.meshes.remove(mesh, do_unlink=True)
        return subdiv_mesh
    except Exception:
        return mesh


def _create_blender_mesh(
    bpy_module: Any,
    geom_meta: dict[str, Any],
    buf: memoryview,
    current_color: int,
    color_registry: ColorRegistry,
    shader_factory: Any,
) -> tuple[Any, np.ndarray]:
    """Build a single Blender Mesh datablock from welded `ldr_tools` arrays via `foreach_set`."""
    part_id = str(geom_meta["id"])
    mesh = bpy_module.data.meshes.new(name=f"ldr_{part_id[:40]}_{current_color}")

    verts_flat = _read_slice(buf, geom_meta["vertices"], np.float32)
    n_verts = verts_flat.size // 3
    if n_verts == 0:
        return (mesh, np.zeros((0, 3), dtype=np.float32))

    indices = _read_slice(buf, geom_meta["vertex_indices"], np.uint32)
    starts = _read_slice(buf, geom_meta["face_start_indices"], np.uint32)
    sizes = _read_slice(buf, geom_meta["face_sizes"], np.uint32)
    face_colors = _read_slice(buf, geom_meta["face_colors"], np.uint32)
    is_face_stud = _read_slice(buf, geom_meta["is_face_stud"], np.uint8)
    has_grainy_slopes = bool(geom_meta.get("has_grainy_slopes", False))
    n_polys = sizes.size

    mesh.vertices.add(n_verts)
    mesh.vertices.foreach_set("co", verts_flat)

    mesh.loops.add(indices.size)
    mesh.loops.foreach_set("vertex_index", indices)

    mesh.polygons.add(n_polys)
    mesh.polygons.foreach_set("loop_start", starts)
    mesh.polygons.foreach_set("loop_total", sizes)

    # Because `ldr_tools` already welded smooth vertices and split vertices along LDraw Type 2
    # hard edges, enabling smooth shading across all polygons gives silky curved bricks/domes/
    # Fabuland heads with razor-sharp flat brick corners!
    mesh.polygons.foreach_set("use_smooth", np.ones(n_polys, dtype=bool))

    if has_grainy_slopes and is_face_stud.size == n_polys:
        attr = mesh.attributes.new(name="ldr_is_stud", type="FLOAT", domain="FACE")
        attr.data.foreach_set("value", is_face_stud.astype(np.float32))

    tex_meta = geom_meta.get("texture_info")
    tex_paths: list[str] = []
    face_tex_indices: np.ndarray | None = None
    if tex_meta is not None:
        tex_paths = list(tex_meta.get("texture_paths") or [])
        face_tex_indices = _read_slice(buf, tex_meta["face_tex_indices"], np.uint8)
        uvs_flat = _read_slice(buf, tex_meta["uvs"], np.float32)
        if uvs_flat.size == indices.size * 2:
            # ldr_tools already outputs Blender-ready bottom-left UV coordinates
            uv_layer = mesh.uv_layers.new(name="UVMap")
            uv_layer.data.foreach_set("uv", uvs_flat)

    # Assign materials cleanly using Studio Booth's procedural LEGO Shader Factory
    if face_colors.size == 1 and tex_meta is None:
        raw_c = int(face_colors[0])
        col_code = current_color if raw_c == 16 else raw_c
        bc = color_registry.resolve(col_code, "ldraw")
        mat = shader_factory.get_or_create_material(
            bc,
            texture_path=None,
            has_grainy_slopes=has_grainy_slopes,
        )
        mesh.materials.append(mat)
    else:
        mat_slot_lookup: dict[tuple[int, str | None], int] = {}
        poly_mat_indices = np.zeros(n_polys, dtype=np.int32)
        single_color = face_colors.size == 1
        base_face_c = int(face_colors[0]) if single_color and face_colors.size > 0 else 16

        for poly_i in range(n_polys):
            raw_c = base_face_c if single_color else int(face_colors[poly_i])
            col_code = current_color if raw_c == 16 else raw_c
            tex_p: str | None = None
            if face_tex_indices is not None and poly_i < face_tex_indices.size:
                tidx = int(face_tex_indices[poly_i])
                if tidx != 255 and tidx < len(tex_paths):
                    tex_p = tex_paths[tidx]
            key = (col_code, tex_p)
            slot_idx = mat_slot_lookup.get(key)
            if slot_idx is None:
                bc = color_registry.resolve(col_code, "ldraw")
                mat = shader_factory.get_or_create_material(
                    bc,
                    texture_path=tex_p,
                    has_grainy_slopes=has_grainy_slopes,
                )
                slot_idx = len(mesh.materials)
                mesh.materials.append(mat)
                mat_slot_lookup[key] = slot_idx
            poly_mat_indices[poly_i] = slot_idx

        mesh.polygons.foreach_set("material_index", poly_mat_indices)

    mesh.validate(verbose=False)
    mesh.update()

    # Smooth faceted curved surfaces cleanly with crease-preserving Catmull-Clark OpenSubdiv
    # while leaving flat bricks, sharp 90° corners, and 48-sided molded stud logos untouched.
    mesh = _apply_crease_preserving_subdivision(bpy_module, mesh, is_face_stud)

    # Store pre-transform loop normals so grainy-slope shaders detect angled slope faces accurately
    if has_grainy_slopes and len(mesh.loops) > 0:
        loop_normals = np.zeros(len(mesh.loops) * 3, dtype=np.float32)
        mesh.loops.foreach_get("normal", loop_normals)
        norm_attr = mesh.attributes.get("ldr_normals") or mesh.attributes.new(
            name="ldr_normals", type="FLOAT_VECTOR", domain="CORNER"
        )
        norm_attr.data.foreach_set("vector", loop_normals)

    verts_3d = verts_flat.reshape((n_verts, 3))
    return (mesh, verts_3d)


def load_sbscene_into_blender(
    bpy_module: Any,
    sbscene_json_path: str | Path,
    color_registry: ColorRegistry,
    shader_factory: Any,
) -> dict[str, Any]:
    """Load a Rust-generated `.sbscene.json` + `.sbscene.bin` directly into Blender."""
    from mathutils import Euler, Matrix, Vector

    header = json.loads(Path(sbscene_json_path).read_text(encoding="utf-8"))
    bin_bytes = Path(header["bin_path"]).read_bytes()
    buf = memoryview(bin_bytes)

    coll_name = "StudioBoothModel"
    old_coll = bpy_module.data.collections.get(coll_name)
    if old_coll is not None:
        for obj in list(old_coll.objects):
            bpy_module.data.objects.remove(obj, do_unlink=True)
        bpy_module.data.collections.remove(old_coll)

    model_coll = bpy_module.data.collections.new(coll_name)
    bpy_module.context.scene.collection.children.link(model_coll)

    scale = float(header.get("scene_scale", 0.0004))
    root_empty = bpy_module.data.objects.new("ModelRoot", None)
    # Match ldr_tools_blender's LDraw (Y-down) -> Blender (Z-up) root orientation & scale
    root_empty.rotation_euler = Euler((math.radians(-90.0), 0.0, 0.0), "XYZ")
    root_empty.scale = (scale, scale, scale)
    model_coll.objects.link(root_empty)

    geom_by_id: dict[str, dict[str, Any]] = {g["id"]: g for g in header.get("geometries", [])}
    mesh_cache: dict[tuple[str, int], tuple[Any, tuple[float, float, float], tuple[float, float, float]]] = {}

    # Compute root matrix (rotation -90 X + uniform scale) for exact world bounding box
    root_rot_scale = Matrix.Rotation(math.radians(-90.0), 4, "X") @ Matrix.Scale(scale, 4)

    world_min = [math.inf, math.inf, math.inf]
    world_max = [-math.inf, -math.inf, -math.inf]
    brick_count = 0

    for grp in header.get("instance_groups", []):
        gid = str(grp["geometry_id"])
        color_code = int(grp["color_code"])
        geom_meta = geom_by_id.get(gid)
        if geom_meta is None:
            continue

        cache_key = (gid, color_code)
        cached = mesh_cache.get(cache_key)
        if cached is None:
            mesh, verts_3d = _create_blender_mesh(
                bpy_module, geom_meta, buf, color_code, color_registry, shader_factory
            )
            if verts_3d.shape[0] == 0:
                continue
            bmin = tuple(float(v) for v in verts_3d.min(axis=0))
            bmax = tuple(float(v) for v in verts_3d.max(axis=0))
            cached = (mesh, bmin, bmax)
            mesh_cache[cache_key] = cached

        mesh, bmin, bmax = cached
        local_corners = (
            Vector((bmin[0], bmin[1], bmin[2])),
            Vector((bmax[0], bmin[1], bmin[2])),
            Vector((bmin[0], bmax[1], bmin[2])),
            Vector((bmax[0], bmax[1], bmin[2])),
            Vector((bmin[0], bmin[1], bmax[2])),
            Vector((bmax[0], bmin[1], bmax[2])),
            Vector((bmin[0], bmax[1], bmax[2])),
            Vector((bmax[0], bmax[1], bmax[2])),
        )

        mats_flat = _read_slice(buf, grp["transforms"], np.float32)
        n_inst = mats_flat.size // 16
        # glam::Mat4::to_cols_array() is column-major; transpose 4x4 for Blender row-major Matrix
        mats_4x4 = mats_flat.reshape((n_inst, 4, 4)).transpose((0, 2, 1))

        for i in range(n_inst):
            mat_local = Matrix(mats_4x4[i].tolist())
            obj = bpy_module.data.objects.new(name=f"{gid[:28]}_{brick_count:05d}", object_data=mesh)
            obj.parent = root_empty
            obj.matrix_local = mat_local
            model_coll.objects.link(obj)

            world_mat = root_rot_scale @ mat_local
            for c in local_corners:
                wc = world_mat @ c
                if wc.x < world_min[0]:
                    world_min[0] = wc.x
                if wc.y < world_min[1]:
                    world_min[1] = wc.y
                if wc.z < world_min[2]:
                    world_min[2] = wc.z
                if wc.x > world_max[0]:
                    world_max[0] = wc.x
                if wc.y > world_max[1]:
                    world_max[1] = wc.y
                if wc.z > world_max[2]:
                    world_max[2] = wc.z

            brick_count += 1

    # Ground model flush onto Z = 0 and center X/Y at origin
    offset = [0.0, 0.0, 0.0]
    if brick_count > 0 and math.isfinite(world_min[2]):
        cx = (world_min[0] + world_max[0]) * 0.5
        cy = (world_min[1] + world_max[1]) * 0.5
        z_shift = -world_min[2]
        offset = [-cx, -cy, z_shift]
        root_empty.location = Vector(offset)
        world_min = [world_min[0] + offset[0], world_min[1] + offset[1], 0.0]
        world_max = [world_max[0] + offset[0], world_max[1] + offset[1], world_max[2] + offset[2]]
    else:
        world_min = [-0.05, -0.05, 0.0]
        world_max = [0.05, 0.05, 0.05]

    return {
        "brick_count": brick_count,
        "unique_meshes": len(mesh_cache),
        "bbox_min": world_min,
        "bbox_max": world_max,
        "root_offset": offset,
        "missing_parts": list(header.get("missing_parts") or []),
        "geometry_engine": "ldr_tools_rust",
    }
