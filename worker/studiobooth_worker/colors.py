"""Unified BrickLink Studio & LDraw color and material finish registry."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class BrickColor:
    code: int
    name: str
    rgb: tuple[float, float, float]  # sRGB 0..1
    alpha: float  # 0..1
    finish: str  # SOLID, TRANSPARENT, CHROME, METALLIC, PEARL, RUBBER, MILKY, GLITTER, SPECKLE, SATIN
    luminance: float = 0.0  # Cycles emission strength (0 = non-emissive; >0 = GITD / Neon / Luminous)


def _hex_to_srgb(hex_str: str) -> tuple[float, float, float]:
    clean = hex_str.strip().lstrip("#")
    if len(clean) != 6:
        return (0.6, 0.6, 0.6)
    r = int(clean[0:2], 16) / 255.0
    g = int(clean[2:4], 16) / 255.0
    b = int(clean[4:6], 16) / 255.0
    return (r, g, b)


def srgb_to_linear(c: float) -> float:
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def rgb_srgb_to_linear(rgb: tuple[float, float, float]) -> tuple[float, float, float]:
    return (srgb_to_linear(rgb[0]), srgb_to_linear(rgb[1]), srgb_to_linear(rgb[2]))


def _category_to_finish(category: str, alpha: float, name: str = "", render_group: str = "") -> str:
    cat = category.strip().lower()
    hay = f"{name} {render_group}".lower()
    if "chrome" in cat:
        return "CHROME"
    if "metallic" in cat:
        return "METALLIC"
    if "pearl" in cat:
        return "PEARL"
    if "rubber" in cat:
        return "RUBBER"
    if "milky" in cat:
        return "MILKY"
    if "glitter" in cat:
        return "GLITTER"
    if "speckle" in cat:
        return "SPECKLE"
    if "satin" in cat or "opal" in hay:
        return "SATIN"
    if "translucent" in hay:
        return "TRANSLUCENT"
    if "transparent" in cat or alpha < 0.95:
        return "TRANSPARENT"
    return "SOLID"


def _infer_luminance(name: str, category: str = "", raw_ldraw_lum: int | None = None) -> float:
    """Return calibrated Cycles emission strength for GITD, Glowing Neon, and Luminous colors."""
    hay = f"{name} {category}".lower().replace("_", " ")
    if "luminous soft" in hay:
        return 1.25
    if "luminous" in hay:
        return 4.5
    if "glowing neon" in hay:
        return 2.5
    if "glow in dark" in hay or "glow in the dark" in hay or "phosphorescent" in hay or "gitd" in hay:
        return 0.75
    if raw_ldraw_lum is not None and raw_ldraw_lum > 0:
        # LDraw LUMINANCE 15 -> ~0.75 (phosphorescent); higher values scale smoothly up to ~4.5
        return max(0.35, min(5.0, raw_ldraw_lum / 20.0))
    return 0.0


# Minimal fallback LDraw color palette so rendering still works even without LDConfig.ldr.
_BUILTIN_LDRAW_COLORS: dict[int, tuple[str, str, float, str, float]] = {
    0: ("Black", "#1B2A34", 1.0, "SOLID", 0.0),
    1: ("Blue", "#1E5AA8", 1.0, "SOLID", 0.0),
    2: ("Green", "#00852B", 1.0, "SOLID", 0.0),
    3: ("Dark Turquoise", "#069D9F", 1.0, "SOLID", 0.0),
    4: ("Red", "#B40000", 1.0, "SOLID", 0.0),
    5: ("Dark Pink", "#D3359D", 1.0, "SOLID", 0.0),
    6: ("Brown", "#543324", 1.0, "SOLID", 0.0),
    7: ("Light Gray", "#8A928D", 1.0, "SOLID", 0.0),
    8: ("Dark Gray", "#545955", 1.0, "SOLID", 0.0),
    9: ("Light Blue", "#97CBD9", 1.0, "SOLID", 0.0),
    10: ("Bright Green", "#58AB41", 1.0, "SOLID", 0.0),
    14: ("Yellow", "#FAC80A", 1.0, "SOLID", 0.0),
    15: ("White", "#F4F4F4", 1.0, "SOLID", 0.0),
    19: ("Tan", "#DEC69C", 1.0, "SOLID", 0.0),
    21: ("Glow In Dark Opaque", "#DFFEAF", 0.98, "MILKY", 0.75),
    25: ("Orange", "#D67923", 1.0, "SOLID", 0.0),
    27: ("Lime", "#A5CA18", 1.0, "SOLID", 0.0),
    28: ("Dark Tan", "#897D62", 1.0, "SOLID", 0.0),
    33: ("Trans-Dark Blue", "#0020A0", 0.5, "TRANSPARENT", 0.0),
    34: ("Trans-Green", "#237841", 0.5, "TRANSPARENT", 0.0),
    36: ("Trans-Red", "#C91A09", 0.5, "TRANSPARENT", 0.0),
    40: ("Trans-Black", "#635F52", 0.5, "TRANSPARENT", 0.0),
    41: ("Trans-Medium Blue", "#559AB7", 0.5, "TRANSPARENT", 0.0),
    42: ("Trans-Neon Green", "#C0FF00", 0.5, "TRANSPARENT", 0.0),
    43: ("Trans-Light Blue", "#AEE9EF", 0.5, "TRANSPARENT", 0.0),
    46: ("Trans-Yellow", "#F5CD2F", 0.5, "TRANSPARENT", 0.0),
    47: ("Trans-Clear", "#FCFCFC", 0.5, "TRANSPARENT", 0.0),
    57: ("Trans-Neon Orange", "#FF800D", 0.5, "TRANSPARENT", 0.0),
    70: ("Reddish Brown", "#582A12", 1.0, "SOLID", 0.0),
    71: ("Light Bluish Gray", "#A0A5A9", 1.0, "SOLID", 0.0),
    72: ("Dark Bluish Gray", "#6C6E68", 1.0, "SOLID", 0.0),
    179: ("Flat Silver", "#898788", 1.0, "METALLIC", 0.0),
    294: ("Glow In Dark Trans", "#BCC5AC", 0.98, "MILKY", 0.75),
    297: ("Pearl Gold", "#AA7F2E", 1.0, "PEARL", 0.0),
    329: ("Glow In Dark White", "#ECECEC", 1.0, "MILKY", 0.75),
    334: ("Chrome Gold", "#DFC176", 1.0, "CHROME", 0.0),
    383: ("Chrome Silver", "#E0E0E0", 1.0, "CHROME", 0.0),
    601: ("Glow In Dark White", "#BDC6AD", 0.98, "MILKY", 0.75),
    # BrickLink Studio Render-Only Translucent / Glow / Neon / Luminous fallback codes
    # (Studio writes these as 509xxx in CustomColorDefinition and 1009xxx = 1_000_000 + LDD code in model.ldr)
    509000: ("Translucent Dark Pink", "#FB96AB", 0.50, "TRANSLUCENT", 0.0),
    509001: ("Translucent Light Purple", "#956F9E", 0.50, "TRANSLUCENT", 0.0),
    509002: ("Translucent Green", "#227740", 0.50, "TRANSLUCENT", 0.0),
    509003: ("Translucent Neon Green", "#BFFE00", 0.50, "TRANSLUCENT", 0.0),
    509004: ("Translucent Dark Blue", "#001F9F", 0.50, "TRANSLUCENT", 0.0),
    509005: ("Translucent Light Blue", "#ADE8EE", 0.50, "TRANSLUCENT", 0.0),
    509006: ("Translucent Red", "#C81908", 0.50, "TRANSLUCENT", 0.0),
    509007: ("Translucent Yellow", "#F4CC2E", 0.50, "TRANSLUCENT", 0.0),
    509008: ("Glow in Dark Red", "#E0685C", 0.98, "MILKY", 0.75),
    509009: ("Glow in Dark Orange", "#F0AB59", 0.98, "MILKY", 0.75),
    509010: ("Glow in Dark Green", "#77BF90", 0.98, "MILKY", 0.75),
    509011: ("Glow in Dark Blue", "#8C9DE6", 0.98, "MILKY", 0.75),
    509012: ("Glow in Dark Purple", "#C38AD1", 0.98, "MILKY", 0.75),
    509013: ("Glowing Neon Red", "#FF073A", 0.75, "TRANSPARENT", 2.6),
    509014: ("Glowing Neon Orange", "#FE7F0C", 0.75, "TRANSPARENT", 2.6),
    509015: ("Glowing Neon Yellow", "#FAFB22", 0.75, "TRANSPARENT", 2.6),
    509016: ("Glowing Neon Green", "#37FE00", 0.75, "TRANSPARENT", 2.6),
    509017: ("Glowing Neon Cyan", "#01FFFF", 0.75, "TRANSPARENT", 2.6),
    509018: ("Glowing Neon Blue", "#035FFF", 0.75, "TRANSPARENT", 2.6),
    509019: ("Glowing Neon Purple", "#A117F2", 0.75, "TRANSPARENT", 2.6),
    509020: ("Glowing Neon Magenta", "#FE59C2", 0.75, "TRANSPARENT", 2.6),
    509021: ("Luminous Soft White", "#FBFBFB", 0.62, "TRANSPARENT", 1.25),
    509022: ("Luminous Soft Warm White", "#FED4AA", 0.62, "TRANSPARENT", 1.25),
    509023: ("Luminous Soft Red", "#C81908", 0.62, "TRANSPARENT", 1.25),
    509024: ("Luminous Soft Amber", "#F0A423", 0.62, "TRANSPARENT", 1.25),
    509025: ("Luminous Soft Green", "#227740", 0.62, "TRANSPARENT", 1.25),
    509026: ("Luminous Soft Blue", "#001F9F", 0.62, "TRANSPARENT", 1.25),
    509027: ("Luminous White", "#FBFBFB", 0.62, "TRANSPARENT", 4.5),
    509029: ("Luminous Red", "#C81908", 0.62, "TRANSPARENT", 4.5),
    509030: ("Luminous Amber", "#F0A423", 0.62, "TRANSPARENT", 4.5),
    509031: ("Luminous Orange", "#EF8E1B", 0.62, "TRANSPARENT", 4.5),
    509032: ("Luminous Yellow", "#F4CC2E", 0.62, "TRANSPARENT", 4.5),
    509033: ("Luminous Green", "#227740", 0.62, "TRANSPARENT", 4.5),
    509034: ("Luminous Cyan", "#ADE8EE", 0.62, "TRANSPARENT", 4.5),
    509035: ("Luminous Blue", "#001F9F", 0.62, "TRANSPARENT", 4.5),
    509036: ("Luminous Purple", "#8429C4", 0.62, "TRANSPARENT", 4.5),
    509037: ("Luminous Magenta", "#DE6594", 0.62, "TRANSPARENT", 4.5),
}

_LDCONFIG_RE = re.compile(
    r"^0\s+!COLOUR\s+(\S+)\s+CODE\s+(-?\d+)\s+VALUE\s+(#[0-9A-Fa-f]{6})(.*)$"
)
_ALPHA_RE = re.compile(r"\bALPHA\s+(\d+)")
_LUMINANCE_RE = re.compile(r"\bLUMINANCE\s+(\d+)")


class ColorRegistry:
    """Resolves both LDraw and BrickLink Studio color IDs to BrickColor definitions."""

    def __init__(self) -> None:
        self.ldraw_colors: dict[int, BrickColor] = {}
        self.studio_colors: dict[int, BrickColor] = {}
        self.studio_to_ldraw: dict[int, int] = {}

        for code, (name, hex_val, alpha, finish, lum) in _BUILTIN_LDRAW_COLORS.items():
            bc = BrickColor(
                code=code,
                name=name,
                rgb=_hex_to_srgb(hex_val),
                alpha=alpha,
                finish=finish,
                luminance=lum,
            )
            self.ldraw_colors[code] = bc
            # BrickLink Studio writes 509xxx render-only colors into model.ldr as 1009xxx (+500_000)
            if 509000 <= code < 510000:
                alias = code + 500000
                self.ldraw_colors[alias] = BrickColor(
                    code=alias,
                    name=name,
                    rgb=bc.rgb,
                    alpha=alpha,
                    finish=finish,
                    luminance=lum,
                )

    def load_ldconfig(self, path: str | Path) -> int:
        """Load LDraw LDConfig.ldr `!COLOUR` definitions."""
        p = Path(path)
        if not p.is_file():
            return 0
        count = 0
        for raw_line in p.read_text(encoding="utf-8", errors="replace").splitlines():
            line = raw_line.strip()
            m = _LDCONFIG_RE.match(line)
            if not m:
                continue
            name, code_str, hex_val, rest = m.groups()
            code = int(code_str)
            alpha = 1.0
            am = _ALPHA_RE.search(rest)
            if am:
                alpha = max(0.0, min(1.0, int(am.group(1)) / 255.0))
            raw_lum: int | None = None
            lm = _LUMINANCE_RE.search(rest)
            if lm:
                raw_lum = int(lm.group(1))
            rest_upper = rest.upper()
            if "CHROME" in rest_upper:
                finish = "CHROME"
            elif "PEARLESCENT" in rest_upper or "PEARL" in name.upper():
                finish = "PEARL"
            elif "METAL" in rest_upper or "METALLIC" in name.upper():
                finish = "METALLIC"
            elif "RUBBER" in rest_upper:
                finish = "RUBBER"
            elif "GLITTER" in rest_upper:
                finish = "GLITTER"
            elif "SPECKLE" in rest_upper:
                finish = "SPECKLE"
            elif "MILKY" in name.upper() or "GLOW" in name.upper():
                finish = "MILKY"
            elif alpha < 0.95 or name.upper().startswith("TRANS"):
                finish = "TRANSPARENT"
            else:
                finish = "SOLID"
            clean_name = name.replace("_", " ")
            lum = _infer_luminance(clean_name, rest, raw_lum)
            self.ldraw_colors[code] = BrickColor(
                code=code,
                name=clean_name,
                rgb=_hex_to_srgb(hex_val),
                alpha=alpha,
                finish=finish,
                luminance=lum,
            )
            count += 1
        return count

    def _load_studio_color_file(self, p: Path, is_render_only_custom: bool = False) -> int:
        if not p.is_file():
            return 0
        count = 0
        lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
        for raw_line in lines[1:]:
            cols = raw_line.split("\t")
            if len(cols) < 11:
                continue
            studio_code_s = cols[0].strip()
            bl_code_s = cols[1].strip()
            ldraw_code_s = cols[2].strip()
            ldd_code_s = cols[3].strip()
            studio_name = cols[4].strip() or cols[6].strip() or f"Color {studio_code_s}"
            lego_name = cols[7].strip() if len(cols) > 7 else ""
            rgb_hex = cols[8].strip()
            alpha_s = cols[9].strip()
            category = cols[10].strip()
            render_group = cols[15].strip() if len(cols) > 15 else ""

            if not studio_code_s or not rgb_hex.startswith("#"):
                continue
            try:
                studio_code = int(studio_code_s)
                alpha = float(alpha_s) if alpha_s else 1.0
            except ValueError:
                continue

            finish = _category_to_finish(category, alpha, f"{studio_name} {lego_name}", render_group)
            lum = _infer_luminance(f"{studio_name} {lego_name}", f"{category} {render_group}")
            bc = BrickColor(
                code=studio_code,
                name=studio_name,
                rgb=_hex_to_srgb(rgb_hex),
                alpha=alpha,
                finish=finish,
                luminance=lum,
            )

            # Prefer canonical entries ("o" in note col) over secondary LEGO duplicates.
            note = cols[12].strip() if len(cols) > 12 else ""
            if studio_code not in self.studio_colors or note == "o" or is_render_only_custom:
                self.studio_colors[studio_code] = bc

            # For CustomColors render-only entries (e.g. 509008 Glow in Dark Red), bl_code is a
            # fallback BrickLink color (e.g. 17 Trans-Red) — never overwrite real BrickLink IDs!
            if bl_code_s and not is_render_only_custom:
                try:
                    bl_code = int(bl_code_s)
                    if bl_code not in self.studio_colors or note == "o":
                        self.studio_colors[bl_code] = bc
                except ValueError:
                    pass

            if ldraw_code_s:
                try:
                    ld_code = int(ldraw_code_s)
                    if studio_code not in self.studio_to_ldraw or note == "o" or is_render_only_custom:
                        self.studio_to_ldraw[studio_code] = ld_code
                    if ld_code not in self.ldraw_colors or note == "o" or is_render_only_custom:
                        self.ldraw_colors[ld_code] = BrickColor(
                            code=ld_code,
                            name=studio_name,
                            rgb=bc.rgb,
                            alpha=alpha,
                            finish=finish,
                            luminance=lum,
                        )
                    # BrickLink Studio writes render-only custom colors into model.ldr as 1_000_000 + LDD_code
                    # (e.g. 509023 Luminous Soft Red / LDD 9023 -> model.ldr code 1009023).
                    if is_render_only_custom:
                        alias_codes: set[int] = set()
                        if 500000 <= ld_code < 600000:
                            alias_codes.add(ld_code + 500000)
                        if ldd_code_s:
                            try:
                                alias_codes.add(1_000_000 + int(ldd_code_s))
                            except ValueError:
                                pass
                        for alias in alias_codes:
                            self.ldraw_colors[alias] = BrickColor(
                                code=alias,
                                name=studio_name,
                                rgb=bc.rgb,
                                alpha=alpha,
                                finish=finish,
                                luminance=lum,
                            )
                except ValueError:
                    pass

            count += 1
        return count

    def load_studio_color_definition(self, path: str | Path) -> int:
        """Load BrickLink Studio's StudioColorDefinition.txt and sibling CustomColors table."""
        p = Path(path)
        count = self._load_studio_color_file(p, is_render_only_custom=False)
        # Also load Studio's Render-Only Glow-in-Dark / Glowing Neon / Luminous definitions
        custom_colors_file = p.parent / "CustomColors" / "CustomColorDefinition.txt"
        if custom_colors_file.is_file():
            count += self._load_studio_color_file(custom_colors_file, is_render_only_custom=True)
        return count

    def resolve(self, code: int, color_space: str = "ldraw") -> BrickColor:
        """Resolve a color code in either 'studio' (model2.ldr) or 'ldraw' space."""
        if color_space == "studio":
            if code in self.studio_colors:
                return self.studio_colors[code]
            if code in self.studio_to_ldraw:
                ld = self.studio_to_ldraw[code]
                if ld in self.ldraw_colors:
                    return self.ldraw_colors[ld]
        if code in self.ldraw_colors:
            return self.ldraw_colors[code]
        # BrickLink Studio writes CustomColors (509xxx) into model.ldr as 1009xxx (+500_000)
        if 1_000_000 <= code < 1_100_000 and (code - 500_000) in self.ldraw_colors:
            return self.ldraw_colors[code - 500_000]
        if code in self.studio_colors:
            return self.studio_colors[code]
        # Direct RGB LDraw syntax 0x2RRGGBB (e.g., 33554432 + rgb)
        if code >= 0x2000000:
            hex_val = f"#{code - 0x2000000:06x}"
            return BrickColor(
                code=code,
                name=f"Direct {hex_val}",
                rgb=_hex_to_srgb(hex_val),
                alpha=1.0,
                finish="SOLID",
            )
        return BrickColor(
            code=code,
            name=f"Unknown ({code})",
            rgb=(0.65, 0.65, 0.65),
            alpha=1.0,
            finish="SOLID",
        )
