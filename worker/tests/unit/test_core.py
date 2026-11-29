"""Pure-Python unit tests for Studio Booth worker parsers, color registry, and Part Library."""

from __future__ import annotations

import base64
from pathlib import Path

from studiobooth_worker.colors import ColorRegistry
from studiobooth_worker.ldraw_index import PartLibraryIndex
from studiobooth_worker.ldraw_parser import (
    LDrawModelLoader,
    detect_color_space,
    ldraw_to_blender_point,
    split_mpd_sections,
)
from studiobooth_worker.protocol import parse_command_line
from studiobooth_worker.stage import compute_auto_fit_camera, lxfml_camera_to_spherical


def test_case_insensitive_part_library_precedence(tmp_path: Path) -> None:
    # Simulate Fabuland pack with capital "Parts/" + "p/" + ignored "collider/"
    pack = tmp_path / "CustomParts 3"
    (pack / "Parts").mkdir(parents=True)
    (pack / "p").mkdir(parents=True)
    (pack / "collider").mkdir(parents=True)
    (pack / "Parts" / "u9150p01c01.dat").write_text("0 Fabuland Lion\n")
    (pack / "p" / "stud-logo4.dat").write_text("0 Stud Logo\n")
    (pack / "collider" / "u9150p01c01.col").write_text("ignored")

    # Official ldraw root with lower priority version of same part
    ldraw = tmp_path / "ldraw"
    (ldraw / "parts").mkdir(parents=True)
    (ldraw / "p").mkdir(parents=True)
    (ldraw / "parts" / "u9150p01c01.dat").write_text("0 Older Part\n")
    (ldraw / "p" / "stud.dat").write_text("0 Plain Stud\n")

    idx = PartLibraryIndex.build_from_roots(custom_packs=[pack], ldraw_roots=[ldraw])

    # Custom pack wins over ldraw root regardless of directory casing
    assert idx.resolve("U9150P01C01.DAT") == pack / "Parts" / "u9150p01c01.dat"
    assert idx.resolve("parts/u9150p01c01.dat") == pack / "Parts" / "u9150p01c01.dat"

    # Stud logo substitution toggle
    assert idx.resolve("stud.dat", stud_logos=False) == ldraw / "p" / "stud.dat"
    assert idx.resolve("stud.dat", stud_logos=True) == pack / "p" / "stud-logo4.dat"


def test_studio_color_definition_and_ldconfig_mapping(tmp_path: Path) -> None:
    studio_def = tmp_path / "StudioColorDefinition.txt"
    studio_def.write_text(
        "Studio Color Code\tBL Color Code\tLDraw Color Code\tLDD color code\tStudio Color Name\tBL Color Name\tLDraw Color Name\tLDD Color Name\tRGB value\tAlpha\tCategoryName\tColor Group Index\tnote\n"
        "3\t3\t14\t24\tYellow\tYellow\tYellow\tBright Yellow\t#FAC80A\t1\tSolid Colors\t2\to\n"
        "12\t12\t47\t40\tTrans-Clear\tTrans-Clear\tTrans_Clear\tTransparent\t#FCFCFC\t0.5\tTransparent Colors\t9\to\n"
        "67\t67\t383\t309\tChrome Silver\tChrome Silver\tChrome_Silver\tMetalized Silver\t#E0E0E0\t1\tChrome Colors\t10\to\n",
        encoding="utf-8",
    )

    reg = ColorRegistry()
    assert reg.load_studio_color_definition(studio_def) == 3

    # BrickLink Studio code 3 == LDraw Yellow (14)
    yellow = reg.resolve(3, "studio")
    assert yellow.name == "Yellow"
    assert yellow.finish == "SOLID"

    trans = reg.resolve(12, "studio")
    assert trans.finish == "TRANSPARENT"

    chrome = reg.resolve(67, "studio")
    assert chrome.finish == "CHROME"


def test_mpd_split_and_pe_tex_info_parsing(tmp_path: Path) -> None:
    # Minimal valid 1x1 PNG bytes
    tiny_png = base64.b64encode(
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
    ).decode("ascii")

    ldraw = tmp_path / "ldraw"
    (ldraw / "parts").mkdir(parents=True)
    (ldraw / "parts" / "2431tex.dat").write_text(
        "0 Tile 1x4\n"
        "3 16 -10 0 10 -10 0 -10 10 0 -10 0 1 0 0 1 0\n",
        encoding="utf-8",
    )

    model_file = tmp_path / "model2.ldr"
    model_file.write_text(
        "0 FILE main.io\n"
        "0 IsSubModel True\n"
        "1 -1 0 0 0 1 0 0 0 1 0 0 0 1 sub_a\n"
        "0 NOFILE\n"
        "0 FILE sub_a\n"
        "0 IsSubModel True\n"
        "1 3 0 0 0 1 0 0 0 1 0 0 0 1 custom_tile.dat\n"
        "1 3 20 0 0 1 0 0 0 1 0 0 0 1 missing_brick_99999.dat\n"
        "0 NOFILE\n"
        "0 FILE custom_tile.dat\n"
        "0 PE_TEX_PATH 0\n"
        f"0 PE_TEX_INFO {tiny_png}\n"
        "1 16 0 0 0 1 0 0 0 1 0 0 0 1 2431tex.dat\n"
        "0 NOFILE\n",
        encoding="utf-8",
    )

    main_sec, sections = split_mpd_sections(model_file.read_text(encoding="utf-8"))
    assert main_sec == "main.io"
    assert detect_color_space(model_file, sections[main_sec]) == "studio"

    idx = PartLibraryIndex.build_from_roots(ldraw_roots=[ldraw])
    loader = LDrawModelLoader(idx, tex_cache_dir=tmp_path / "tex")
    parsed = loader.parse(model_file)

    assert len(parsed.instances) == 2
    assert parsed.missing_parts == ["missing_brick_99999.dat"]
    tile_geom = parsed.geometries["custom_tile.dat"]
    assert len(tile_geom.faces) == 1
    assert tile_geom.face_uvs[0] == ((0.0, 1.0), (0.0, 0.0), (1.0, 0.0))
    assert tile_geom.face_materials[0][2] is not None
    assert Path(tile_geom.face_materials[0][2]).exists()


def test_coordinate_and_camera_helpers() -> None:
    # LDraw Y=-24 (one brick height up) -> Blender Z=+0.0096m
    bx, by, bz = ldraw_to_blender_point((10.0, -24.0, 20.0))
    assert abs(bx - 0.004) < 1e-9
    assert abs(by - 0.008) < 1e-9
    assert abs(bz - 0.0096) < 1e-9

    auto = compute_auto_fit_camera([-0.1, -0.1, 0.0], [0.1, 0.1, 0.15])
    assert auto["distance"] > 0.2
    assert auto["focal_length_mm"] == 50.0

    cam = lxfml_camera_to_spherical(
        transformation=[-0.677, 0.0, 0.735, 0.479, 0.757, 0.442, -0.557, 0.652, -0.513, -103.2, 125.7, -100.7],
        distance_cm=185.18,
        fov_deg=24.67,
        orthographic=False,
        root_offset=[0.0, 0.0, 0.0],
    )
    assert cam["distance"] > 1.0
    assert 40.0 < cam["focal_length_mm"] < 70.0


def test_protocol_command_parsing() -> None:
    assert parse_command_line('{"cmd":"ping","req_id":"1"}\n') == {"cmd": "ping", "req_id": "1"}
    assert parse_command_line("not-json") is None
