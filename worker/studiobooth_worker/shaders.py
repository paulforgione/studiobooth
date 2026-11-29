"""Procedural Cycles LEGO material & shader library.

All shaders are generated procedurally in Python (no opaque .blend asset files) and support
live parameter updates (bevel radius, micro-scratches, fingerprints/smudges, subtle per-brick
color variation) without rebuilding mesh geometry.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .colors import BrickColor, rgb_srgb_to_linear
from .compat import get_bsdf_input, set_bsdf_input


@dataclass
class RealismSettings:
    bevel_mode: str = "subtle"  # none | subtle | realistic
    micro_scratches: float = 0.25  # 0..1
    fingerprints: float = 0.15  # 0..1
    color_variation: bool = True

    @property
    def bevel_radius_meters(self) -> float:
        return {"none": 0.0, "subtle": 0.00018, "realistic": 0.00035}.get(
            self.bevel_mode.lower(), 0.00018
        )


class LegoShaderFactory:
    """Creates and live-updates procedural Cycles shaders for every BrickColor + optional UV decal."""

    def __init__(self, bpy_module: Any, realism: RealismSettings | None = None) -> None:
        self.bpy = bpy_module
        self.realism = realism or RealismSettings()
        self._materials: dict[tuple[int, str, str | None, bool], Any] = {}
        self._image_cache: dict[str, Any] = {}

    def _load_image(self, image_path: str) -> Any:
        if image_path in self._image_cache:
            return self._image_cache[image_path]
        img = self.bpy.data.images.load(image_path, check_existing=True)
        self._image_cache[image_path] = img
        return img

    def get_or_create_material(
        self,
        brick_color: BrickColor,
        texture_path: str | None = None,
        has_grainy_slopes: bool = False,
    ) -> Any:
        key = (brick_color.code, brick_color.finish, texture_path, has_grainy_slopes)
        existing = self._materials.get(key)
        if existing is not None:
            return existing

        tex_tag = f"_tex_{Path(texture_path).stem[:10]}" if texture_path else ""
        slope_tag = "_slope" if has_grainy_slopes else ""
        mat_name = f"SB_{brick_color.finish}_{brick_color.code}_{brick_color.name[:16]}{slope_tag}{tex_tag}"
        mat = self.bpy.data.materials.new(name=mat_name)
        mat.use_nodes = True
        self._build_node_tree(mat, brick_color, texture_path, has_grainy_slopes)
        self._materials[key] = mat
        return mat

    def update_realism(self, realism: RealismSettings) -> None:
        """Update bevel, scratch, smudge, and color-variation nodes across all live materials."""
        self.realism = realism
        bevel_r = realism.bevel_radius_meters
        scratch_amt = max(0.0, min(1.0, realism.micro_scratches))
        smudge_amt = max(0.0, min(1.0, realism.fingerprints))
        var_strength = 0.018 if realism.color_variation else 0.0

        for mat in self._materials.values():
            nt = mat.node_tree
            if nt is None:
                continue
            bevel = nt.nodes.get("SB_Bevel")
            if bevel is not None:
                bevel.inputs["Radius"].default_value = bevel_r

            scratch_mul = nt.nodes.get("SB_ScratchStrength")
            if scratch_mul is not None:
                scratch_mul.inputs[1].default_value = scratch_amt * 0.14

            smudge_mul = nt.nodes.get("SB_SmudgeStrength")
            if smudge_mul is not None:
                smudge_mul.inputs[1].default_value = smudge_amt * 0.22

            bump = nt.nodes.get("SB_ScratchBump")
            if bump is not None:
                bump.inputs["Strength"].default_value = scratch_amt * 0.035

            col_var_mul = nt.nodes.get("SB_ColorVarStrength")
            if col_var_mul is not None:
                col_var_mul.inputs[1].default_value = var_strength

    def _build_node_tree(
        self,
        mat: Any,
        bc: BrickColor,
        texture_path: str | None,
        has_grainy_slopes: bool = False,
    ) -> None:
        nt = mat.node_tree
        nodes = nt.nodes
        links = nt.links
        nodes.clear()

        out = nodes.new("ShaderNodeOutputMaterial")
        out.location = (900, 0)

        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.name = "SB_BSDF"
        bsdf.location = (550, 0)

        finish = bc.finish.upper()
        is_transmissive = finish in ("TRANSPARENT", "TRANSLUCENT", "GLITTER") or (
            finish in ("SATIN", "RUBBER") and (bc.alpha < 0.95 or "trans" in bc.name.lower())
        )

        lin_r, lin_g, lin_b = rgb_srgb_to_linear(bc.rgb)
        base_rgba = (lin_r, lin_g, lin_b, 1.0)
        if is_transmissive:
            # Cycles attenuates transmissive Base Color at every wall entry & exit (4-8x on hollow
            # LEGO bricks). Lifting linear channels gently prevents dark reds/greens/blues from
            # collapsing to black inside multi-walled bricks while keeping hues deep and saturated.
            trans_rgba = (
                min(1.0, lin_r ** 0.75) if lin_r > 0.0 else 0.0,
                min(1.0, lin_g ** 0.75) if lin_g > 0.0 else 0.0,
                min(1.0, lin_b ** 0.75) if lin_b > 0.0 else 0.0,
                1.0,
            )
        else:
            trans_rgba = base_rgba

        # --- Base color + subtle per-brick Object Info Random variation ---
        obj_info = nodes.new("ShaderNodeObjectInfo")
        obj_info.location = (-800, 300)

        # Center random around 0 (-0.5..+0.5) and scale by variation strength
        sub_half = nodes.new("ShaderNodeMath")
        sub_half.operation = "SUBTRACT"
        sub_half.location = (-600, 300)
        sub_half.inputs[1].default_value = 0.5
        links.new(obj_info.outputs["Random"], sub_half.inputs[0])

        var_mul = nodes.new("ShaderNodeMath")
        var_mul.name = "SB_ColorVarStrength"
        var_mul.operation = "MULTIPLY"
        var_mul.location = (-420, 300)
        var_mul.inputs[1].default_value = 0.018 if self.realism.color_variation else 0.0
        links.new(sub_half.outputs["Value"], var_mul.inputs[0])

        val_add = nodes.new("ShaderNodeMath")
        val_add.operation = "ADD"
        val_add.location = (-240, 300)
        val_add.inputs[0].default_value = 1.0
        links.new(var_mul.outputs["Value"], val_add.inputs[1])

        hsv = nodes.new("ShaderNodeHueSaturation")
        hsv.location = (-40, 260)
        hsv.inputs["Hue"].default_value = 0.5
        hsv.inputs["Saturation"].default_value = 1.0
        hsv.inputs["Color"].default_value = trans_rgba
        links.new(val_add.outputs["Value"], hsv.inputs["Value"])

        color_output = hsv.outputs["Color"]
        links.new(color_output, bsdf.inputs["Base Color"])

        # --- Glow-in-the-Dark (GITD) / Glowing Neon / Luminous Emission ---
        if bc.luminance > 0.0:
            emit_col_sock = get_bsdf_input(bsdf, "Emission Color", "Emission")
            emit_str_sock = get_bsdf_input(bsdf, "Emission Strength")
            if emit_col_sock is not None:
                # Authentic phosphorescent green-white glow tint for standard white/trans GITD
                if bc.code in (294, 329, 601):
                    emit_rgba = (0.58, 0.96, 0.42, 1.0)
                elif bc.code == 21:
                    emit_rgba = (0.64, 1.0, 0.36, 1.0)
                else:
                    emit_rgba = base_rgba
                emit_col_sock.default_value = emit_rgba
            if emit_str_sock is not None:
                emit_str_sock.default_value = float(bc.luminance)

        # --- Procedural Surface Imperfections (Micro-Scratches + Fingerprints/Smudges) ---
        tex_coord = nodes.new("ShaderNodeTexCoord")
        tex_coord.location = (-950, -180)

        # High-frequency anisotropic-ish noise for fine ABS micro-scratches
        scratch_map = nodes.new("ShaderNodeMapping")
        scratch_map.location = (-750, -100)
        scratch_map.inputs["Scale"].default_value = (180.0, 420.0, 180.0)
        links.new(tex_coord.outputs["Object"], scratch_map.inputs["Vector"])

        scratch_noise = nodes.new("ShaderNodeTexNoise")
        scratch_noise.location = (-550, -100)
        scratch_noise.inputs["Scale"].default_value = 2.8
        scratch_noise.inputs["Detail"].default_value = 8.0
        scratch_noise.inputs["Roughness"].default_value = 0.65
        links.new(scratch_map.outputs["Vector"], scratch_noise.inputs["Vector"])

        scratch_ramp = nodes.new("ShaderNodeValToRGB")
        scratch_ramp.location = (-340, -100)
        scratch_ramp.color_ramp.elements[0].position = 0.62
        scratch_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        scratch_ramp.color_ramp.elements[1].position = 0.78
        scratch_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        links.new(scratch_noise.outputs["Fac"], scratch_ramp.inputs["Fac"])

        scratch_mul = nodes.new("ShaderNodeMath")
        scratch_mul.name = "SB_ScratchStrength"
        scratch_mul.operation = "MULTIPLY"
        scratch_mul.location = (-80, -100)
        scratch_mul.inputs[1].default_value = max(0.0, min(1.0, self.realism.micro_scratches)) * 0.14
        links.new(scratch_ramp.outputs["Color"], scratch_mul.inputs[0])

        # Broad low-frequency noise for fingerprints / handling smudges
        smudge_noise = nodes.new("ShaderNodeTexNoise")
        smudge_noise.location = (-550, -340)
        smudge_noise.inputs["Scale"].default_value = 28.0
        smudge_noise.inputs["Detail"].default_value = 4.0
        smudge_noise.inputs["Distortion"].default_value = 1.4
        links.new(tex_coord.outputs["Object"], smudge_noise.inputs["Vector"])

        smudge_ramp = nodes.new("ShaderNodeValToRGB")
        smudge_ramp.location = (-340, -340)
        smudge_ramp.color_ramp.elements[0].position = 0.45
        smudge_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        smudge_ramp.color_ramp.elements[1].position = 0.75
        smudge_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        links.new(smudge_noise.outputs["Fac"], smudge_ramp.inputs["Fac"])

        smudge_mul = nodes.new("ShaderNodeMath")
        smudge_mul.name = "SB_SmudgeStrength"
        smudge_mul.operation = "MULTIPLY"
        smudge_mul.location = (-80, -320)
        smudge_mul.inputs[1].default_value = max(0.0, min(1.0, self.realism.fingerprints)) * 0.22
        links.new(smudge_ramp.outputs["Color"], smudge_mul.inputs[0])

        # Finish-calibrated base roughness & physical shader parameters
        base_roughness = 0.085
        ior = 1.46  # Real molded LEGO ABS plastic

        if finish == "TRANSPARENT":
            # Polycarbonate glass (Makrolon): IOR 1.585, crisp transmission, low roughness
            base_roughness = 0.035
            ior = 1.585
            set_bsdf_input(bsdf, 1.0, "Transmission Weight", "Transmission")
            set_bsdf_input(bsdf, 0.0, "Metallic")
            set_bsdf_input(bsdf, 0.55, "Specular IOR Level", "Specular")
            set_bsdf_input(bsdf, 0.25, "Coat Weight", "Clearcoat")
            set_bsdf_input(bsdf, 0.02, "Coat Roughness", "Clearcoat Roughness")
        elif finish == "TRANSLUCENT":
            # BrickLink Studio Render-Only Translucent polycarbonate: frosted light-scattering glass
            base_roughness = 0.12
            ior = 1.54
            set_bsdf_input(bsdf, 0.88, "Transmission Weight", "Transmission")
            set_bsdf_input(bsdf, 0.0, "Metallic")
            set_bsdf_input(bsdf, 0.52, "Specular IOR Level", "Specular")
            set_bsdf_input(bsdf, 0.18, "Subsurface Weight", "Subsurface")
            set_bsdf_input(bsdf, 0.0025, "Subsurface Scale")
            set_bsdf_input(bsdf, 0.25, "Coat Weight", "Clearcoat")
            set_bsdf_input(bsdf, 0.04, "Coat Roughness", "Clearcoat Roughness")
        elif finish == "CHROME":
            base_roughness = 0.04
            set_bsdf_input(bsdf, 1.0, "Metallic")
            set_bsdf_input(bsdf, 0.35, "Coat Weight", "Clearcoat")
        elif finish == "METALLIC":
            base_roughness = 0.22
            set_bsdf_input(bsdf, 1.0, "Metallic")
            set_bsdf_input(bsdf, 0.15, "Anisotropic")
        elif finish == "PEARL":
            base_roughness = 0.18
            set_bsdf_input(bsdf, 0.72, "Metallic")
            set_bsdf_input(bsdf, 0.25, "Coat Weight", "Clearcoat")
            set_bsdf_input(bsdf, 0.08, "Coat Roughness", "Clearcoat Roughness")
        elif finish == "SATIN":
            if is_transmissive:
                # Real LEGO Satin / Opal Trans-* bricks: frosted opalescent polycarbonate
                base_roughness = 0.16
                ior = 1.585
                set_bsdf_input(bsdf, 0.80, "Transmission Weight", "Transmission")
                set_bsdf_input(bsdf, 0.0, "Metallic")
                set_bsdf_input(bsdf, 0.28, "Subsurface Weight", "Subsurface")
                set_bsdf_input(bsdf, 0.0025, "Subsurface Scale")
                set_bsdf_input(bsdf, 0.42, "Coat Weight", "Clearcoat")
                set_bsdf_input(bsdf, 0.04, "Coat Roughness", "Clearcoat Roughness")
            else:
                base_roughness = 0.14
                set_bsdf_input(bsdf, 0.35, "Metallic")
                set_bsdf_input(bsdf, 0.25, "Coat Weight", "Clearcoat")
                set_bsdf_input(bsdf, 0.08, "Coat Roughness", "Clearcoat Roughness")
        elif finish == "RUBBER":
            if is_transmissive:
                base_roughness = 0.36
                ior = 1.48
                set_bsdf_input(bsdf, 0.72, "Transmission Weight", "Transmission")
                set_bsdf_input(bsdf, 0.15, "Subsurface Weight", "Subsurface")
                set_bsdf_input(bsdf, 0.0, "Metallic")
                set_bsdf_input(bsdf, 0.38, "Specular IOR Level", "Specular")
            else:
                base_roughness = 0.62
                ior = 1.52
                set_bsdf_input(bsdf, 0.0, "Metallic")
                set_bsdf_input(bsdf, 0.35, "Specular IOR Level", "Specular")
        elif finish == "MILKY":
            base_roughness = 0.20
            ior = 1.49
            set_bsdf_input(bsdf, 0.35, "Subsurface Weight", "Subsurface")
            set_bsdf_input(bsdf, 0.25, "Transmission Weight", "Transmission")
        elif finish in ("GLITTER", "SPECKLE"):
            base_roughness = 0.06 if finish == "GLITTER" else 0.16
            ior = 1.585 if finish == "GLITTER" else 1.46
            if finish == "GLITTER":
                set_bsdf_input(bsdf, 0.92, "Transmission Weight", "Transmission")
            set_bsdf_input(bsdf, 0.35, "Coat Weight", "Clearcoat")
        else:
            # Standard molded LEGO ABS plastic
            base_roughness = 0.11
            ior = 1.46
            set_bsdf_input(bsdf, 0.0, "Metallic")
            set_bsdf_input(bsdf, 0.48, "Specular IOR Level", "Specular")
            set_bsdf_input(bsdf, 0.04, "Subsurface Weight", "Subsurface")
            set_bsdf_input(bsdf, 0.0015, "Subsurface Scale")
            set_bsdf_input(bsdf, 0.08, "Coat Weight", "Clearcoat")
            set_bsdf_input(bsdf, 0.05, "Coat Roughness", "Clearcoat Roughness")

        set_bsdf_input(bsdf, ior, "IOR")

        # Sum base_roughness + scratch + smudge, clamped to [0.02, 0.92]
        imp_add = nodes.new("ShaderNodeMath")
        imp_add.operation = "ADD"
        imp_add.location = (120, -200)
        links.new(scratch_mul.outputs["Value"], imp_add.inputs[0])
        links.new(smudge_mul.outputs["Value"], imp_add.inputs[1])

        rough_add = nodes.new("ShaderNodeMath")
        rough_add.operation = "ADD"
        rough_add.use_clamp = True
        rough_add.location = (300, -180)
        rough_add.inputs[0].default_value = base_roughness
        links.new(imp_add.outputs["Value"], rough_add.inputs[1])

        rough_sock = get_bsdf_input(bsdf, "Roughness")
        if rough_sock is not None:
            links.new(rough_add.outputs["Value"], rough_sock)

        # --- Cycles Bevel Node + Subtle Scratch Micro-Bump ---
        bevel = nodes.new("ShaderNodeBevel")
        bevel.name = "SB_Bevel"
        bevel.samples = 4
        bevel.location = (120, -420)
        bevel.inputs["Radius"].default_value = self.realism.bevel_radius_meters

        bump = nodes.new("ShaderNodeBump")
        bump.name = "SB_ScratchBump"
        bump.location = (330, -380)
        bump.inputs["Strength"].default_value = (
            max(0.0, min(1.0, self.realism.micro_scratches)) * 0.035
        )
        bump.inputs["Distance"].default_value = 0.0005
        links.new(scratch_ramp.outputs["Color"], bump.inputs["Height"])
        links.new(bevel.outputs["Normal"], bump.inputs["Normal"])

        final_normal_sock = bump.outputs["Normal"]

        # Authentic LEGO matte grainy texture on angled slope faces (powered by ldr_tools slope detection)
        if has_grainy_slopes and finish == "SOLID":
            slope_noise = nodes.new("ShaderNodeTexNoise")
            slope_noise.location = (-100, -580)
            slope_noise.inputs["Scale"].default_value = 2200.0
            slope_noise.inputs["Detail"].default_value = 6.0
            slope_noise.inputs["Roughness"].default_value = 0.75
            links.new(tex_coord.outputs["Object"], slope_noise.inputs["Vector"])

            # Detect angled faces (not horizontal top/bottom and not vertical sides) via ldr_normals
            attr_norm = nodes.new("ShaderNodeAttribute")
            attr_norm.attribute_name = "ldr_normals"
            attr_norm.location = (-560, -640)

            sep_xyz = nodes.new("ShaderNodeSeparateXYZ")
            sep_xyz.location = (-360, -640)
            links.new(attr_norm.outputs["Vector"], sep_xyz.inputs["Vector"])

            abs_y = nodes.new("ShaderNodeMath")
            abs_y.operation = "ABSOLUTE"
            abs_y.location = (-180, -640)
            links.new(sep_xyz.outputs["Y"], abs_y.inputs[0])

            # Sloped faces in LDraw local space have 0.08 < |ny| < 0.96
            gt_min = nodes.new("ShaderNodeMath")
            gt_min.operation = "GREATER_THAN"
            gt_min.location = (0, -620)
            gt_min.inputs[1].default_value = 0.08
            links.new(abs_y.outputs["Value"], gt_min.inputs[0])

            lt_max = nodes.new("ShaderNodeMath")
            lt_max.operation = "LESS_THAN"
            lt_max.location = (0, -760)
            lt_max.inputs[1].default_value = 0.96
            links.new(abs_y.outputs["Value"], lt_max.inputs[0])

            is_angled = nodes.new("ShaderNodeMath")
            is_angled.operation = "MULTIPLY"
            is_angled.location = (180, -680)
            links.new(gt_min.outputs["Value"], is_angled.inputs[0])
            links.new(lt_max.outputs["Value"], is_angled.inputs[1])

            slope_strength = nodes.new("ShaderNodeMath")
            slope_strength.operation = "MULTIPLY"
            slope_strength.location = (330, -680)
            slope_strength.inputs[1].default_value = 0.16
            links.new(is_angled.outputs["Value"], slope_strength.inputs[0])

            slope_bump = nodes.new("ShaderNodeBump")
            slope_bump.location = (470, -520)
            slope_bump.inputs["Distance"].default_value = 0.0004
            links.new(slope_strength.outputs["Value"], slope_bump.inputs["Strength"])
            links.new(slope_noise.outputs["Fac"], slope_bump.inputs["Height"])
            links.new(final_normal_sock, slope_bump.inputs["Normal"])
            final_normal_sock = slope_bump.outputs["Normal"]

            # Slightly raise roughness on grainy slope faces
            slope_r_mul = nodes.new("ShaderNodeMath")
            slope_r_mul.operation = "MULTIPLY"
            slope_r_mul.location = (300, -280)
            slope_r_mul.inputs[1].default_value = 0.24
            links.new(is_angled.outputs["Value"], slope_r_mul.inputs[0])

            rough_slope = nodes.new("ShaderNodeMath")
            rough_slope.operation = "ADD"
            rough_slope.use_clamp = True
            rough_slope.location = (430, -200)
            links.new(rough_add.outputs["Value"], rough_slope.inputs[0])
            links.new(slope_r_mul.outputs["Value"], rough_slope.inputs[1])
            if rough_sock is not None:
                links.new(rough_slope.outputs["Value"], rough_sock)

        norm_sock = get_bsdf_input(bsdf, "Normal")
        if norm_sock is not None:
            links.new(final_normal_sock, norm_sock)

        # --- Optional PE_TEX_INFO UV Decal overlay as opaque printed ink ---
        # Composited via MixShader (not Base Color mix) so printed artwork stays 100% opaque,
        # non-metallic, and non-emissive even on Transparent, Translucent, Luminous, Chrome, or GITD bricks!
        final_shader_out = bsdf.outputs["BSDF"]
        if texture_path:
            tex_img = nodes.new("ShaderNodeTexImage")
            tex_img.name = "SB_DecalImage"
            tex_img.location = (220, 480)
            tex_img.extension = "CLIP"
            tex_img.image = self._load_image(texture_path)

            decal_bsdf = nodes.new("ShaderNodeBsdfPrincipled")
            decal_bsdf.name = "SB_DecalBSDF"
            decal_bsdf.location = (580, 420)
            links.new(tex_img.outputs["Color"], decal_bsdf.inputs["Base Color"])
            set_bsdf_input(decal_bsdf, 0.0, "Metallic")
            set_bsdf_input(decal_bsdf, 0.0, "Transmission Weight", "Transmission")
            set_bsdf_input(decal_bsdf, 1.48, "IOR")
            set_bsdf_input(decal_bsdf, 0.48, "Specular IOR Level", "Specular")
            set_bsdf_input(decal_bsdf, 0.14, "Coat Weight", "Clearcoat")
            set_bsdf_input(decal_bsdf, 0.05, "Coat Roughness", "Clearcoat Roughness")

            ink_rough = nodes.new("ShaderNodeMath")
            ink_rough.operation = "ADD"
            ink_rough.use_clamp = True
            ink_rough.location = (380, 260)
            ink_rough.inputs[0].default_value = 0.15
            links.new(imp_add.outputs["Value"], ink_rough.inputs[1])
            ink_rough_sock = get_bsdf_input(decal_bsdf, "Roughness")
            if ink_rough_sock is not None:
                links.new(ink_rough.outputs["Value"], ink_rough_sock)

            ink_norm_sock = get_bsdf_input(decal_bsdf, "Normal")
            if ink_norm_sock is not None:
                links.new(final_normal_sock, ink_norm_sock)

            mix_decal_shader = nodes.new("ShaderNodeMixShader")
            mix_decal_shader.name = "SB_DecalMixShader"
            mix_decal_shader.location = (900, 140)
            links.new(tex_img.outputs["Alpha"], mix_decal_shader.inputs["Fac"])
            links.new(bsdf.outputs["BSDF"], mix_decal_shader.inputs[1])
            links.new(decal_bsdf.outputs["BSDF"], mix_decal_shader.inputs[2])
            final_shader_out = mix_decal_shader.outputs["Shader"]
            out.location = (1100, 140)

        links.new(final_shader_out, out.inputs["Surface"])
