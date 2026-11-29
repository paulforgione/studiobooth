"""Self-contained LDraw / Studio model2.ldr parser and instanced Blender geometry builder.

Supports:
- Standard .ldr / .mpd files (LDraw color codes, main color = 16)
- BrickLink Studio model2.ldr (BrickLink color codes, main color = -1, inline 0 FILE bricks/flex parts)
- Studio PartDesigner 0 PE_TEX_PATH / 0 PE_TEX_INFO inline base64 PNG decals & trailing UV coords
- BFC winding certification (CW / CCW / INVERTNEXT) and negative-determinant transform handling
- True Blender mesh datablock instancing with per-object main-color material slots
- Seam-gap micro-shrink and LDraw stud-logo primitive substitution
"""

from __future__ import annotations

import base64
import hashlib
import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .colors import ColorRegistry
from .ldraw_index import PartLibraryIndex, normalize_ref

# 1 LDU = 0.4 mm = 0.0004 m
LDU_TO_METERS = 0.0004
MAIN_COLOR_SENTINEL = -999  # Unified internal sentinel for LDraw 16 / Studio -1

Mat4 = tuple[
    tuple[float, float, float, float],
    tuple[float, float, float, float],
    tuple[float, float, float, float],
    tuple[float, float, float, float],
]
Vec3 = tuple[float, float, float]
Vec2 = tuple[float, float]

IDENTITY_MAT4: Mat4 = (
    (1.0, 0.0, 0.0, 0.0),
    (0.0, 1.0, 0.0, 0.0),
    (0.0, 0.0, 1.0, 0.0),
    (0.0, 0.0, 0.0, 1.0),
)


def mat4_from_ldraw(
    x: float,
    y: float,
    z: float,
    a: float,
    b: float,
    c: float,
    d: float,
    e: float,
    f: float,
    g: float,
    h: float,
    i: float,
) -> Mat4:
    return (
        (a, b, c, x),
        (d, e, f, y),
        (g, h, i, z),
        (0.0, 0.0, 0.0, 1.0),
    )


def mat4_mul(m1: Mat4, m2: Mat4) -> Mat4:
    out: list[tuple[float, float, float, float]] = []
    for r in range(4):
        row = tuple(
            m1[r][0] * m2[0][c]
            + m1[r][1] * m2[1][c]
            + m1[r][2] * m2[2][c]
            + m1[r][3] * m2[3][c]
            for c in range(4)
        )
        out.append(row)  # type: ignore[arg-type]
    return (out[0], out[1], out[2], out[3])


def mat4_det3(m: Mat4) -> float:
    return (
        m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
        - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
        + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
    )


def transform_point(m: Mat4, p: Vec3) -> Vec3:
    x, y, z = p
    return (
        m[0][0] * x + m[0][1] * y + m[0][2] * z + m[0][3],
        m[1][0] * x + m[1][1] * y + m[1][2] * z + m[1][3],
        m[2][0] * x + m[2][1] * y + m[2][2] * z + m[2][3],
    )


def ldraw_to_blender_point(p: Vec3) -> Vec3:
    """Convert LDraw (X-right, Y-down, Z-back) in LDU to Blender (X-right, Y-back, Z-up) in meters."""
    return (p[0] * LDU_TO_METERS, p[2] * LDU_TO_METERS, -p[1] * LDU_TO_METERS)


def ldraw_mat_to_blender_mat(m: Mat4) -> Mat4:
    """Conjugate an LDraw transform matrix into Blender's Z-up meter space: B * M * B^-1."""
    # B maps (x, y, z) -> (x, z, -y); B^-1 maps (X, Y, Z) -> (X, -Z, Y)
    b_rot: Mat4 = (
        (1.0, 0.0, 0.0, 0.0),
        (0.0, 0.0, 1.0, 0.0),
        (0.0, -1.0, 0.0, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    )
    b_inv: Mat4 = (
        (1.0, 0.0, 0.0, 0.0),
        (0.0, 0.0, -1.0, 0.0),
        (0.0, 1.0, 0.0, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    )
    res = mat4_mul(mat4_mul(b_rot, m), b_inv)
    return (
        (res[0][0], res[0][1], res[0][2], res[0][3] * LDU_TO_METERS),
        (res[1][0], res[1][1], res[1][2], res[1][3] * LDU_TO_METERS),
        (res[2][0], res[2][1], res[2][2], res[2][3] * LDU_TO_METERS),
        (0.0, 0.0, 0.0, 1.0),
    )


@dataclass
class PeTexInfo:
    path_index: int  # -1 = current file, >=0 = Nth type-1 child ref
    image_path: str  # path to decoded PNG file on disk
    # Optional planar projection matrix if PE_TEX_INFO carries transform tokens
    proj_matrix: Mat4 | None = None
    proj_bounds: tuple[float, float, float, float] | None = None


@dataclass
class BrickGeometry:
    """Flattened triangle/quad geometry for a single reusable LEGO brick part in local Blender meters."""

    part_id: str
    vertices: list[Vec3] = field(default_factory=list)
    faces: list[tuple[int, ...]] = field(default_factory=list)
    # Material key per face: (color_code_or_sentinel, color_space, texture_path_or_none)
    face_materials: list[tuple[int, str, str | None]] = field(default_factory=list)
    # UV coordinates per face (matching face vertex count) or None if untextured
    face_uvs: list[tuple[Vec2, ...] | None] = field(default_factory=list)
    bbox_min: Vec3 = (0.0, 0.0, 0.0)
    bbox_max: Vec3 = (0.0, 0.0, 0.0)


@dataclass
class BrickInstance:
    part_id: str
    color_code: int
    color_space: str  # "studio" or "ldraw"
    transform_ldraw: Mat4
    inline_tex: PeTexInfo | None = None


@dataclass
class ParsedModel:
    name: str
    color_space: str
    instances: list[BrickInstance]
    geometries: dict[str, BrickGeometry]
    missing_parts: list[str]


def split_mpd_sections(text: str) -> tuple[str, dict[str, list[str]]]:
    """Split an MPD / model2.ldr / .ldr file into {normalized_name: lines} and return main section name."""
    sections: dict[str, list[str]] = {}
    main_name: str | None = None
    current_name: str | None = None
    current_lines: list[str] = []

    for raw in text.splitlines():
        line = raw.lstrip("\ufeff").rstrip("\r\n")
        stripped = line.strip()
        upper = stripped.upper()
        if upper.startswith("0 FILE "):
            if current_name is not None:
                sections[current_name] = current_lines
            raw_sec_name = stripped[7:].strip()
            current_name = normalize_ref(raw_sec_name)
            if main_name is None:
                main_name = current_name
            current_lines = []
        elif upper == "0 NOFILE":
            if current_name is not None:
                sections[current_name] = current_lines
                current_name = None
                current_lines = []
        else:
            if current_name is None:
                current_name = "__main__"
                if main_name is None:
                    main_name = current_name
            current_lines.append(line)

    if current_name is not None and current_name not in sections:
        sections[current_name] = current_lines

    return (main_name or "__main__", sections)


def detect_color_space(model_path: Path, lines: list[str]) -> str:
    """Detect whether an LDraw file uses BrickLink Studio codes (model2.ldr) or standard LDraw codes."""
    if model_path.name.lower() == "model2.ldr":
        return "studio"
    for line in lines[:200]:
        s = line.strip()
        if s.startswith("0 IsSubModel "):
            return "studio"
        if s.startswith("1 -1 "):
            return "studio"
    return "ldraw"


def _is_main_color(code: int, color_space: str) -> bool:
    # Neither LDraw nor BrickLink Studio uses -1 or 16 as a concrete brick color:
    # -1 is Studio's main-color sentinel (used in model2.ldr & its embedded .dat sections)
    # and 16 is LDraw's main-color sentinel (used in external parts & .ldr/.mpd files).
    _ = color_space
    return code == -1 or code == 16


def _decode_pe_tex_png(b64_payload: str, cache_dir: Path) -> str | None:
    """Decode an inline base64 PNG from `0 PE_TEX_INFO` to a cached file on disk."""
    payload = b64_payload.strip()
    if not payload:
        return None
    digest = hashlib.sha1(payload.encode("ascii", errors="ignore")).hexdigest()[:16]
    out_path = cache_dir / f"pe_tex_{digest}.png"
    if not out_path.exists():
        try:
            raw = base64.b64decode(payload)
            if not raw.startswith(b"\x89PNG"):
                return None
            cache_dir.mkdir(parents=True, exist_ok=True)
            out_path.write_bytes(raw)
        except Exception:
            return None
    return str(out_path)


def _parse_pe_tex_info_line(rest: str, path_index: int, cache_dir: Path) -> PeTexInfo | None:
    """Parse `0 PE_TEX_INFO ... <base64>` (both simple and matrix-projected variants)."""
    tokens = rest.split()
    if not tokens:
        return None
    b64_token = tokens[-1]
    img_path = _decode_pe_tex_png(b64_token, cache_dir)
    if img_path is None:
        return None
    proj_matrix: Mat4 | None = None
    proj_bounds: tuple[float, float, float, float] | None = None
    # Variant: 0 PE_TEX_INFO x y z a b c d e f g h i minx miny maxx maxy <b64>
    if len(tokens) >= 17:
        try:
            nums = [float(t) for t in tokens[:16]]
            proj_matrix = mat4_from_ldraw(*nums[:12])
            proj_bounds = (nums[12], nums[13], nums[14], nums[15])
        except ValueError:
            pass
    return PeTexInfo(
        path_index=path_index,
        image_path=img_path,
        proj_matrix=proj_matrix,
        proj_bounds=proj_bounds,
    )


class LDrawModelLoader:
    """Parses a Model (.ldr/.mpd/model2.ldr) into instanced BrickGeometry + BrickInstance lists."""

    def __init__(
        self,
        part_index: PartLibraryIndex,
        tex_cache_dir: Path,
        stud_logos: bool = False,
    ) -> None:
        self.part_index = part_index
        self.tex_cache_dir = tex_cache_dir
        self.stud_logos = stud_logos
        self._embedded_sections: dict[str, list[str]] = {}
        self._root_color_space: str = "ldraw"
        self._file_line_cache: dict[str, list[str]] = {}
        self._missing_set: set[str] = set()
        self._geometry_cache: dict[str, BrickGeometry] = {}

    def _is_submodel_section(self, sec_name: str, lines: list[str]) -> bool:
        """Distinguish multi-brick sub-model assemblies from individual brick .dat definitions."""
        if sec_name.endswith(".dat"):
            # Individual brick definition (official, unofficial, custom, or inline flex part)
            return False
        for line in lines[:40]:
            s = line.strip()
            if s.startswith("0 IsSubModel True"):
                return True
        # Non-.dat MPD sections are assemblies unless they directly contain polygon geometry
        has_polys = any(l.strip().startswith(("3 ", "4 ")) for l in lines[:200])
        return not has_polys

    def _get_lines_for_ref(self, ref: str) -> tuple[list[str] | None, str]:
        """Return (lines, canonical_color_space) for an embedded section or external Part Library file."""
        norm = normalize_ref(ref)
        if norm in self._embedded_sections:
            lines = self._embedded_sections[norm]
            return (lines, self._root_color_space)

        if norm in self._file_line_cache:
            return (self._file_line_cache[norm], "ldraw")

        resolved = self.part_index.resolve(ref, stud_logos=self.stud_logos)
        if resolved is None:
            self._missing_set.add(ref.strip())
            return (None, "ldraw")

        try:
            lines = resolved.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            self._missing_set.add(ref.strip())
            return (None, "ldraw")

        self._file_line_cache[norm] = lines
        return (lines, "ldraw")

    def parse(self, model_path: str | Path) -> ParsedModel:
        p = Path(model_path)
        text = p.read_text(encoding="utf-8", errors="replace")
        main_sec, sections = split_mpd_sections(text)
        self._embedded_sections = sections
        main_lines = sections.get(main_sec, [])
        root_color_space = detect_color_space(p, main_lines)
        self._root_color_space = root_color_space

        instances: list[BrickInstance] = []
        self._collect_instances(
            section_lines=main_lines,
            parent_mat=IDENTITY_MAT4,
            parent_color=MAIN_COLOR_SENTINEL,
            color_space=root_color_space,
            instances=instances,
            depth=0,
        )

        # Build reusable BrickGeometry per unique part_id (+ optional inline tex hash)
        for inst in instances:
            geom_key = inst.part_id
            if inst.inline_tex is not None:
                geom_key = f"{inst.part_id}::tex::{Path(inst.inline_tex.image_path).stem}"
                inst.part_id = geom_key
            if geom_key not in self._geometry_cache:
                base_ref = geom_key.split("::tex::", 1)[0]
                self._geometry_cache[geom_key] = self._build_brick_geometry(
                    base_ref, geom_key, inst.inline_tex
                )

        return ParsedModel(
            name=p.stem,
            color_space=root_color_space,
            instances=instances,
            geometries=dict(self._geometry_cache),
            missing_parts=sorted(self._missing_set),
        )

    def _collect_instances(
        self,
        section_lines: list[str],
        parent_mat: Mat4,
        parent_color: int,
        color_space: str,
        instances: list[BrickInstance],
        depth: int,
    ) -> None:
        if depth > 24:
            return
        pending_tex_path: int | None = None
        pending_textures: dict[int, PeTexInfo] = {}
        type1_index = 0

        for raw in section_lines:
            line = raw.strip()
            if not line:
                continue
            if line.startswith("0 PE_TEX_PATH"):
                parts = line.split()
                if len(parts) >= 3:
                    try:
                        pending_tex_path = int(parts[2])
                    except ValueError:
                        pending_tex_path = 0
                continue
            if line.startswith("0 PE_TEX_INFO"):
                rest = line[len("0 PE_TEX_INFO") :].strip()
                pidx = pending_tex_path if pending_tex_path is not None else 0
                tex = _parse_pe_tex_info_line(rest, pidx, self.tex_cache_dir)
                if tex is not None:
                    pending_textures[pidx] = tex
                pending_tex_path = None
                continue

            if not line.startswith("1 "):
                continue

            parts = line.split(None, 14)
            if len(parts) < 15:
                continue
            try:
                raw_col = int(parts[1])
                nums = [float(v) for v in parts[2:14]]
            except ValueError:
                continue
            ref = parts[14].strip()
            norm_ref = normalize_ref(ref)
            child_mat = mat4_mul(parent_mat, mat4_from_ldraw(*nums))
            child_color = parent_color if _is_main_color(raw_col, color_space) else raw_col
            child_tex = pending_textures.get(type1_index)
            type1_index += 1

            # Recurse into embedded sub-models; emit BrickInstance for leaf parts (.dat)
            if norm_ref in self._embedded_sections and self._is_submodel_section(
                norm_ref, self._embedded_sections[norm_ref]
            ):
                self._collect_instances(
                    section_lines=self._embedded_sections[norm_ref],
                    parent_mat=child_mat,
                    parent_color=child_color,
                    color_space=color_space,
                    instances=instances,
                    depth=depth + 1,
                )
            else:
                instances.append(
                    BrickInstance(
                        part_id=norm_ref,
                        color_code=child_color if child_color != MAIN_COLOR_SENTINEL else (15 if color_space == "ldraw" else 1),
                        color_space=color_space,
                        transform_ldraw=child_mat,
                        inline_tex=child_tex,
                    )
                )

    def _build_brick_geometry(
        self,
        part_ref: str,
        geom_key: str,
        inherited_tex: PeTexInfo | None,
    ) -> BrickGeometry:
        geom = BrickGeometry(part_id=geom_key)
        self._accumulate_geometry(
            ref=part_ref,
            mat=IDENTITY_MAT4,
            inherited_color=MAIN_COLOR_SENTINEL,
            inherited_cs="ldraw",
            inherited_tex=inherited_tex,
            invert_winding=False,
            geom=geom,
            depth=0,
        )
        if geom.vertices:
            xs = [v[0] for v in geom.vertices]
            ys = [v[1] for v in geom.vertices]
            zs = [v[2] for v in geom.vertices]
            geom.bbox_min = (min(xs), min(ys), min(zs))
            geom.bbox_max = (max(xs), max(ys), max(zs))
        return geom

    def _accumulate_geometry(
        self,
        ref: str,
        mat: Mat4,
        inherited_color: int,
        inherited_cs: str,
        inherited_tex: PeTexInfo | None,
        invert_winding: bool,
        geom: BrickGeometry,
        depth: int,
    ) -> None:
        if depth > 24:
            return
        lines, file_cs = self._get_lines_for_ref(ref)
        if lines is None:
            return

        local_cw = False
        invert_next = False
        pending_tex_path: int | None = None
        local_textures: dict[int, PeTexInfo] = {}
        type1_index = 0

        # Active texture for polygons directly inside this file (PE_TEX_PATH -1 or inherited)
        active_tex_path: str | None = inherited_tex.image_path if inherited_tex else None

        for raw in lines:
            line = raw.strip()
            if not line:
                continue

            if line.startswith("0 "):
                upper = line.upper()
                if "BFC" in upper:
                    tokens = upper.split()
                    if "INVERTNEXT" in tokens:
                        invert_next = True
                    if "CW" in tokens:
                        local_cw = True
                    elif "CCW" in tokens:
                        local_cw = False
                elif line.startswith("0 PE_TEX_PATH"):
                    parts = line.split()
                    if len(parts) >= 3:
                        try:
                            pending_tex_path = int(parts[2])
                        except ValueError:
                            pending_tex_path = 0
                elif line.startswith("0 PE_TEX_INFO"):
                    rest = line[len("0 PE_TEX_INFO") :].strip()
                    pidx = pending_tex_path if pending_tex_path is not None else 0
                    tex = _parse_pe_tex_info_line(rest, pidx, self.tex_cache_dir)
                    if tex is not None:
                        local_textures[pidx] = tex
                        if pidx == -1:
                            active_tex_path = tex.image_path
                    pending_tex_path = None
                continue

            if line.startswith("1 "):
                parts = line.split(None, 14)
                if len(parts) < 15:
                    invert_next = False
                    continue
                try:
                    raw_col = int(parts[1])
                    nums = [float(v) for v in parts[2:14]]
                except ValueError:
                    invert_next = False
                    continue
                sub_ref = parts[14].strip()
                sub_local = mat4_from_ldraw(*nums)
                sub_mat = mat4_mul(mat, sub_local)
                sub_det_flip = mat4_det3(sub_local) < 0.0
                sub_invert = invert_winding ^ invert_next ^ sub_det_flip
                invert_next = False

                if _is_main_color(raw_col, file_cs):
                    sub_color = inherited_color
                    sub_cs = inherited_cs
                else:
                    sub_color = raw_col
                    sub_cs = file_cs

                sub_tex = local_textures.get(type1_index) or inherited_tex
                type1_index += 1

                self._accumulate_geometry(
                    ref=sub_ref,
                    mat=sub_mat,
                    inherited_color=sub_color,
                    inherited_cs=sub_cs,
                    inherited_tex=sub_tex,
                    invert_winding=sub_invert,
                    geom=geom,
                    depth=depth + 1,
                )
                continue

            if line.startswith("3 ") or line.startswith("4 "):
                is_quad = line.startswith("4 ")
                tokens = line.split()
                min_tokens = 14 if is_quad else 11
                if len(tokens) < min_tokens:
                    invert_next = False
                    continue
                try:
                    raw_col = int(tokens[1])
                    coords = [float(t) for t in tokens[2:min_tokens]]
                except ValueError:
                    invert_next = False
                    continue

                if _is_main_color(raw_col, file_cs):
                    face_col = inherited_color
                    face_cs = inherited_cs
                else:
                    face_col = raw_col
                    face_cs = file_cs

                n_verts = 4 if is_quad else 3
                raw_pts = [
                    ldraw_to_blender_point(
                        transform_point(mat, (coords[k * 3], coords[k * 3 + 1], coords[k * 3 + 2]))
                    )
                    for k in range(n_verts)
                ]

                uvs: tuple[Vec2, ...] | None = None
                expected_uv_tokens = min_tokens + (n_verts * 2)
                tex_for_face: str | None = None
                if len(tokens) >= expected_uv_tokens and active_tex_path is not None:
                    try:
                        uv_floats = [float(t) for t in tokens[min_tokens:expected_uv_tokens]]
                        uvs = tuple((uv_floats[k * 2], uv_floats[k * 2 + 1]) for k in range(n_verts))
                        tex_for_face = active_tex_path
                    except ValueError:
                        uvs = None

                flip = invert_winding ^ local_cw
                if flip:
                    raw_pts.reverse()
                    if uvs is not None:
                        uvs = tuple(reversed(uvs))

                base_idx = len(geom.vertices)
                geom.vertices.extend(raw_pts)
                geom.faces.append(tuple(base_idx + k for k in range(n_verts)))
                geom.face_materials.append((face_col, face_cs, tex_for_face))
                geom.face_uvs.append(uvs)
                invert_next = False
                continue

            invert_next = False


def build_blender_scene_from_parsed(
    bpy_module: Any,
    parsed: ParsedModel,
    color_registry: ColorRegistry,
    shader_factory: Any,
    seam_gap_mode: str = "subtle",
) -> dict[str, Any]:
    """Instantiate parsed BrickGeometry and BrickInstances into the active Blender scene.

    Uses shared bpy.data.meshes datablocks with OBJECT-linked main-color slot 0 for high
    memory efficiency on 10,000+ piece models.
    """
    from mathutils import Matrix, Vector

    # Clean existing model collection if reloading
    coll_name = "StudioBoothModel"
    old_coll = bpy_module.data.collections.get(coll_name)
    if old_coll is not None:
        for obj in list(old_coll.objects):
            bpy_module.data.objects.remove(obj, do_unlink=True)
        bpy_module.data.collections.remove(old_coll)

    model_coll = bpy_module.data.collections.new(coll_name)
    bpy_module.context.scene.collection.children.link(model_coll)

    root_empty = bpy_module.data.objects.new("ModelRoot", None)
    model_coll.objects.link(root_empty)

    gap_mm = {"none": 0.0, "subtle": 0.04, "realistic": 0.08}.get(seam_gap_mode.lower(), 0.04)
    gap_m = gap_mm * 0.001

    mesh_cache: dict[str, tuple[Any, list[tuple[int, str, str | None]], Vec3, Vec3]] = {}

    # 1. Build one Blender Mesh datablock per unique BrickGeometry
    for geom_key, geom in parsed.geometries.items():
        if not geom.faces:
            continue
        mesh = bpy_module.data.meshes.new(name=f"brick_{geom_key[:48]}")
        mesh.from_pydata(geom.vertices, [], geom.faces)

        # Deduplicate material slots on this mesh; slot 0 is reserved for MAIN_COLOR (OBJECT-linked)
        slot_keys: list[tuple[int, str, str | None]] = [(MAIN_COLOR_SENTINEL, "ldraw", None)]
        slot_lookup: dict[tuple[int, str, str | None], int] = {slot_keys[0]: 0}

        for mk in geom.face_materials:
            if mk[0] == MAIN_COLOR_SENTINEL and mk[2] is None:
                continue
            if mk not in slot_lookup:
                slot_lookup[mk] = len(slot_keys)
                slot_keys.append(mk)

        # Populate mesh material slots
        mesh.materials.append(None)  # Slot 0 placeholder (overridden per-Object)
        for mk in slot_keys[1:]:
            col_code, cs, tex_path = mk
            if col_code == MAIN_COLOR_SENTINEL:
                # Decal on main-colored face: placeholder, overridden per-Object if needed
                mesh.materials.append(None)
            else:
                bc = color_registry.resolve(col_code, cs)
                mat = shader_factory.get_or_create_material(bc, texture_path=tex_path)
                mesh.materials.append(mat)

        # Assign per-polygon material indices + smooth/sharp edges via normal split
        has_any_uv = any(uv is not None for uv in geom.face_uvs)
        uv_layer = mesh.uv_layers.new(name="UVMap") if has_any_uv else None

        for poly_idx, poly in enumerate(mesh.polygons):
            mk = geom.face_materials[poly_idx]
            poly.material_index = slot_lookup.get(mk, 0)
            poly.use_smooth = False
            if uv_layer is not None:
                f_uv = geom.face_uvs[poly_idx]
                if f_uv is not None:
                    for loop_offset, loop_idx in enumerate(poly.loop_indices):
                        if loop_offset < len(f_uv):
                            u, v = f_uv[loop_offset]
                            uv_layer.data[loop_idx].uv = (u, 1.0 - v)

        mesh.validate(verbose=False)
        mesh.update()
        mesh_cache[geom_key] = (mesh, slot_keys, geom.bbox_min, geom.bbox_max)

    # 2. Create instanced Objects for each BrickInstance
    world_min = [math.inf, math.inf, math.inf]
    world_max = [-math.inf, -math.inf, -math.inf]
    created_objects = 0

    for idx, inst in enumerate(parsed.instances):
        cached = mesh_cache.get(inst.part_id)
        if cached is None:
            continue
        mesh, slot_keys, bmin, bmax = cached

        obj = bpy_module.data.objects.new(name=f"{inst.part_id[:32]}_{idx:05d}", object_data=mesh)
        obj.parent = root_empty
        model_coll.objects.link(obj)

        bl_mat = Matrix(ldraw_mat_to_blender_mat(inst.transform_ldraw))

        # Apply subtle seam-gap shrink around brick's local bounding center
        if gap_m > 0.0:
            dx = bmax[0] - bmin[0]
            dy = bmax[1] - bmin[1]
            dz = bmax[2] - bmin[2]
            cx = (bmin[0] + bmax[0]) * 0.5
            cy = (bmin[1] + bmax[1]) * 0.5
            cz = (bmin[2] + bmax[2]) * 0.5
            sx = max(0.97, (dx - 2.0 * gap_m) / dx) if dx > 0.001 else 1.0
            sy = max(0.97, (dy - 2.0 * gap_m) / dy) if dy > 0.001 else 1.0
            sz = max(0.97, (dz - 2.0 * gap_m) / dz) if dz > 0.001 else 1.0
            t_to = Matrix.Translation(Vector((cx, cy, cz)))
            t_back = Matrix.Translation(Vector((-cx, -cy, -cz)))
            s_mat = Matrix.Diagonal((sx, sy, sz, 1.0))
            bl_mat = bl_mat @ t_to @ s_mat @ t_back

        obj.matrix_local = bl_mat

        # Assign per-Object main-color material (and any main-color decal slots)
        bc = color_registry.resolve(inst.color_code, inst.color_space)
        main_mat = shader_factory.get_or_create_material(bc, texture_path=None)
        for slot_idx, sk in enumerate(slot_keys):
            if sk[0] == MAIN_COLOR_SENTINEL:
                obj.material_slots[slot_idx].link = "OBJECT"
                if sk[2] is None:
                    obj.material_slots[slot_idx].material = main_mat
                else:
                    obj.material_slots[slot_idx].material = shader_factory.get_or_create_material(
                        bc, texture_path=sk[2]
                    )

        # Accumulate world bounding box
        corners = (
            Vector((bmin[0], bmin[1], bmin[2])),
            Vector((bmax[0], bmin[1], bmin[2])),
            Vector((bmin[0], bmax[1], bmin[2])),
            Vector((bmax[0], bmax[1], bmin[2])),
            Vector((bmin[0], bmin[1], bmax[2])),
            Vector((bmax[0], bmin[1], bmax[2])),
            Vector((bmin[0], bmax[1], bmax[2])),
            Vector((bmax[0], bmax[1], bmax[2])),
        )
        for corner in corners:
            wc = bl_mat @ corner
            for axis in range(3):
                if wc[axis] < world_min[axis]:
                    world_min[axis] = wc[axis]
                if wc[axis] > world_max[axis]:
                    world_max[axis] = wc[axis]

        created_objects += 1

    # Ground the model flush onto Z = 0 and center X/Y at origin
    offset = (0.0, 0.0, 0.0)
    if created_objects > 0 and math.isfinite(world_min[2]):
        cx = (world_min[0] + world_max[0]) * 0.5
        cy = (world_min[1] + world_max[1]) * 0.5
        z_shift = -world_min[2]
        offset = (-cx, -cy, z_shift)
        root_empty.location = Vector(offset)
        world_min = [world_min[0] + offset[0], world_min[1] + offset[1], 0.0]
        world_max = [world_max[0] + offset[0], world_max[1] + offset[1], world_max[2] + offset[2]]
    else:
        world_min = [-0.05, -0.05, 0.0]
        world_max = [0.05, 0.05, 0.05]

    return {
        "brick_count": created_objects,
        "unique_meshes": len(mesh_cache),
        "bbox_min": world_min,
        "bbox_max": world_max,
        "root_offset": list(offset),
        "missing_parts": parsed.missing_parts,
    }
