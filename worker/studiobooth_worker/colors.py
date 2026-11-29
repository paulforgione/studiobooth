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


def _category_to_finish(category: str, alpha: float) -> str:
    cat = category.strip().lower()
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
    if "satin" in cat:
        return "SATIN"
    if "transparent" in cat or alpha < 0.95:
        return "TRANSPARENT"
    return "SOLID"


# Minimal fallback LDraw color palette so rendering still works even without LDConfig.ldr.
_BUILTIN_LDRAW_COLORS: dict[int, tuple[str, str, float, str]] = {
    0: ("Black", "#1B2A34", 1.0, "SOLID"),
    1: ("Blue", "#1E5AA8", 1.0, "SOLID"),
    2: ("Green", "#00852B", 1.0, "SOLID"),
    3: ("Dark Turquoise", "#069D9F", 1.0, "SOLID"),
    4: ("Red", "#B40000", 1.0, "SOLID"),
    5: ("Dark Pink", "#D3359D", 1.0, "SOLID"),
    6: ("Brown", "#543324", 1.0, "SOLID"),
    7: ("Light Gray", "#8A928D", 1.0, "SOLID"),
    8: ("Dark Gray", "#545955", 1.0, "SOLID"),
    9: ("Light Blue", "#97CBD9", 1.0, "SOLID"),
    10: ("Bright Green", "#58AB41", 1.0, "SOLID"),
    14: ("Yellow", "#FAC80A", 1.0, "SOLID"),
    15: ("White", "#F4F4F4", 1.0, "SOLID"),
    19: ("Tan", "#DEC69C", 1.0, "SOLID"),
    25: ("Orange", "#D67923", 1.0, "SOLID"),
    27: ("Lime", "#A5CA18", 1.0, "SOLID"),
    28: ("Dark Tan", "#897D62", 1.0, "SOLID"),
    33: ("Trans-Dark Blue", "#0020A0", 0.5, "TRANSPARENT"),
    34: ("Trans-Green", "#237841", 0.5, "TRANSPARENT"),
    36: ("Trans-Red", "#C91A09", 0.5, "TRANSPARENT"),
    40: ("Trans-Black", "#635F52", 0.5, "TRANSPARENT"),
    41: ("Trans-Medium Blue", "#559AB7", 0.5, "TRANSPARENT"),
    42: ("Trans-Neon Green", "#C0FF00", 0.5, "TRANSPARENT"),
    43: ("Trans-Light Blue", "#AEE9EF", 0.5, "TRANSPARENT"),
    46: ("Trans-Yellow", "#F5CD2F", 0.5, "TRANSPARENT"),
    47: ("Trans-Clear", "#FCFCFC", 0.5, "TRANSPARENT"),
    57: ("Trans-Neon Orange", "#FF800D", 0.5, "TRANSPARENT"),
    70: ("Reddish Brown", "#582A12", 1.0, "SOLID"),
    71: ("Light Bluish Gray", "#A0A5A9", 1.0, "SOLID"),
    72: ("Dark Bluish Gray", "#6C6E68", 1.0, "SOLID"),
    179: ("Flat Silver", "#898788", 1.0, "METALLIC"),
    297: ("Pearl Gold", "#AA7F2E", 1.0, "PEARL"),
    334: ("Chrome Gold", "#DFC176", 1.0, "CHROME"),
    383: ("Chrome Silver", "#E0E0E0", 1.0, "CHROME"),
}

_LDCONFIG_RE = re.compile(
    r"^0\s+!COLOUR\s+(\S+)\s+CODE\s+(-?\d+)\s+VALUE\s+(#[0-9A-Fa-f]{6})(.*)$"
)
_ALPHA_RE = re.compile(r"\bALPHA\s+(\d+)")


class ColorRegistry:
    """Resolves both LDraw and BrickLink Studio color IDs to BrickColor definitions."""

    def __init__(self) -> None:
        self.ldraw_colors: dict[int, BrickColor] = {}
        self.studio_colors: dict[int, BrickColor] = {}
        self.studio_to_ldraw: dict[int, int] = {}

        for code, (name, hex_val, alpha, finish) in _BUILTIN_LDRAW_COLORS.items():
            self.ldraw_colors[code] = BrickColor(
                code=code,
                name=name,
                rgb=_hex_to_srgb(hex_val),
                alpha=alpha,
                finish=finish,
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
            self.ldraw_colors[code] = BrickColor(
                code=code,
                name=name.replace("_", " "),
                rgb=_hex_to_srgb(hex_val),
                alpha=alpha,
                finish=finish,
            )
            count += 1
        return count

    def load_studio_color_definition(self, path: str | Path) -> int:
        """Load BrickLink Studio's tab-separated StudioColorDefinition.txt."""
        p = Path(path)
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
            studio_name = cols[4].strip() or cols[6].strip() or f"Color {studio_code_s}"
            rgb_hex = cols[8].strip()
            alpha_s = cols[9].strip()
            category = cols[10].strip()

            if not studio_code_s or not rgb_hex.startswith("#"):
                continue
            try:
                studio_code = int(studio_code_s)
                alpha = float(alpha_s) if alpha_s else 1.0
            except ValueError:
                continue

            finish = _category_to_finish(category, alpha)
            bc = BrickColor(
                code=studio_code,
                name=studio_name,
                rgb=_hex_to_srgb(rgb_hex),
                alpha=alpha,
                finish=finish,
            )

            # Prefer canonical entries ("o" in note col) over secondary LEGO duplicates.
            note = cols[12].strip() if len(cols) > 12 else ""
            if studio_code not in self.studio_colors or note == "o":
                self.studio_colors[studio_code] = bc

            if bl_code_s:
                try:
                    bl_code = int(bl_code_s)
                    if bl_code not in self.studio_colors or note == "o":
                        self.studio_colors[bl_code] = bc
                except ValueError:
                    pass

            if ldraw_code_s:
                try:
                    ld_code = int(ldraw_code_s)
                    if studio_code not in self.studio_to_ldraw or note == "o":
                        self.studio_to_ldraw[studio_code] = ld_code
                    if ld_code not in self.ldraw_colors or note == "o":
                        self.ldraw_colors[ld_code] = BrickColor(
                            code=ld_code,
                            name=studio_name,
                            rgb=bc.rgb,
                            alpha=alpha,
                            finish=finish,
                        )
                except ValueError:
                    pass

            count += 1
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
