"""Case-insensitive multi-layer Part Library resolver.

Precedence order:
1. Embedded parts inside the .io / .mpd Model (handled by the parser)
2. User-registered Custom Part Packs (e.g., Fabuland, Bionicle)
3. BrickLink Studio CustomParts
4. BrickLink Studio incremental NewParts/Updates (newest numeric update first)
5. BrickLink Studio ldraw (UnOfficial, LEGO, official) or standalone LDraw library
"""

from __future__ import annotations

import json
import os
from pathlib import Path


def normalize_ref(ref: str) -> str:
    """Normalize an LDraw part reference to lowercase forward-slash form."""
    cleaned = ref.strip().replace("\\", "/")
    while cleaned.startswith("./"):
        cleaned = cleaned[2:]
    return cleaned.lower()


class PartLibraryIndex:
    """Case-insensitive lookup table mapping LDraw part references to absolute file paths."""

    def __init__(self, entries: dict[str, str] | None = None) -> None:
        self._map: dict[str, Path] = {}
        if entries:
            for k, v in entries.items():
                self._map[normalize_ref(k)] = Path(v)

    def __len__(self) -> int:
        return len(self._map)

    @classmethod
    def from_manifest_file(cls, manifest_path: str | Path) -> "PartLibraryIndex":
        data = json.loads(Path(manifest_path).read_text(encoding="utf-8"))
        entries = data.get("entries", data) if isinstance(data, dict) else {}
        return cls(entries)

    @classmethod
    def build_from_roots(
        cls,
        custom_packs: list[str | Path] | None = None,
        studio_custom_parts: str | Path | None = None,
        studio_new_parts_updates: str | Path | None = None,
        ldraw_roots: list[str | Path] | None = None,
    ) -> "PartLibraryIndex":
        """Scan ordered Part Library roots directly (used by standalone CLI & tests)."""
        idx = cls()
        ordered_dirs: list[Path] = []

        # 2. User Custom Part Packs
        for pack in custom_packs or []:
            p = Path(pack)
            if p.is_dir():
                ordered_dirs.append(p)

        # 3. Studio CustomParts
        if studio_custom_parts:
            p = Path(studio_custom_parts)
            if p.is_dir():
                ordered_dirs.append(p)

        # 4. Studio NewParts/Updates/* (newest numeric update first)
        if studio_new_parts_updates:
            upd_root = Path(studio_new_parts_updates)
            if upd_root.is_dir():
                subdirs = [d for d in upd_root.iterdir() if d.is_dir() and not d.name.startswith("__")]
                subdirs.sort(key=lambda d: (int(d.name) if d.name.isdigit() else -1, d.name), reverse=True)
                ordered_dirs.extend(subdirs)

        # 5. Studio ldraw / standalone LDraw roots
        for root in ldraw_roots or []:
            r = Path(root)
            if not r.is_dir():
                continue
            # Studio ldraw puts UnOfficial and LEGO alongside parts/ and p/.
            for sub in ("UnOfficial", "LEGO"):
                sub_p = r / sub
                if sub_p.is_dir():
                    ordered_dirs.append(sub_p)
            ordered_dirs.append(r)

        for layer_dir in ordered_dirs:
            idx._index_directory(layer_dir)
        return idx

    def _index_directory(self, root: Path) -> None:
        """Index .dat/.ldr/.mpd files case-insensitively, skipping collider/connectivity folders."""
        skip_dirs = {"collider", "connectivity", "__macosx", ".git"}
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if d.lower() not in skip_dirs]
            cur = Path(dirpath)
            rel_dir = cur.relative_to(root)
            rel_parts = [p.lower() for p in rel_dir.parts]

            for fname in filenames:
                low_name = fname.lower()
                if not low_name.endswith((".dat", ".ldr", ".mpd")):
                    continue
                full_path = cur / fname

                # Register keys in priority order (first-layer wins):
                # 1) Relative path from layer root (e.g., parts/s/2431s01.dat)
                rel_key = "/".join(rel_parts + [low_name]) if rel_parts else low_name
                self._map.setdefault(rel_key, full_path)

                # 2) Relative path stripped of leading 'parts/' or 'p/' so LDraw refs like
                #    's/2431s01.dat', '48/4-4cyli.dat', or 'u9150p01c01.dat' resolve directly.
                if rel_parts and rel_parts[0] in ("parts", "p"):
                    stripped = "/".join(rel_parts[1:] + [low_name])
                    self._map.setdefault(stripped, full_path)
                    if rel_parts[0] == "p":
                        self._map.setdefault("p/" + stripped, full_path)
                    else:
                        self._map.setdefault("parts/" + stripped, full_path)
                elif not rel_parts:
                    self._map.setdefault("parts/" + low_name, full_path)

                # 3) Bare filename fallback (only if not inside a nested special subdir like '48/' or '8/'
                #    so hi-res primitives don't hijack standard primitives).
                if not rel_parts or rel_parts in (["parts"], ["p"]):
                    self._map.setdefault(low_name, full_path)

    def resolve(self, ref: str, stud_logos: bool = False) -> Path | None:
        """Resolve an LDraw reference, optionally substituting stud-logo primitives."""
        key = normalize_ref(ref)

        if stud_logos:
            base = key.rsplit("/", 1)[-1]
            if base == "stud.dat":
                for logo_candidate in ("p/stud-logo4.dat", "stud-logo4.dat", "p/stud-logo.dat", "stud-logo.dat"):
                    if logo_candidate in self._map:
                        return self._map[logo_candidate]
            elif base == "stud2.dat":
                for logo_candidate in ("p/stud2-logo4.dat", "stud2-logo4.dat"):
                    if logo_candidate in self._map:
                        return self._map[logo_candidate]

        for candidate in (key, f"parts/{key}", f"p/{key}"):
            found = self._map.get(candidate)
            if found is not None:
                return found

        # Try bare filename if ref had a subdir prefix not matched directly
        if "/" in key:
            bare = key.rsplit("/", 1)[-1]
            found = self._map.get(bare)
            if found is not None:
                return found
        return None
