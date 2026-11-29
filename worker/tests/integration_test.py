"""End-to-end headless Blender Metal integration test against real local Studio models and Fabuland pack.

Run with:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python worker/tests/integration_test.py
"""

from __future__ import annotations

import sys
import tempfile
import zipfile
from pathlib import Path

WORKER_ROOT = Path(__file__).resolve().parent.parent
if str(WORKER_ROOT) not in sys.path:
    sys.path.insert(0, str(WORKER_ROOT))

import bpy  # type: ignore[import-not-found]

from studiobooth_worker.session import WorkerSession
from studiobooth_worker.stage import raycast_focus_from_uv


def main() -> None:
    studio_ldraw = Path("/Applications/Studio 2.0/ldraw")
    studio_custom = Path.home() / ".local/share/Stud.io/CustomParts"
    studio_updates = Path.home() / ".local/share/Stud.io/NewParts/Updates"
    studio_colors = Path("/Applications/Studio 2.0/data/StudioColorDefinition.txt")
    fabuland_pack = Path.home() / "Downloads/CustomParts 3"
    banana_io = Path("/Applications/Studio 2.0/Sample/Banana.io")

    assert studio_ldraw.is_dir(), f"Missing Studio ldraw at {studio_ldraw}"
    assert banana_io.is_file(), f"Missing sample Banana.io at {banana_io}"

    with tempfile.TemporaryDirectory(prefix="sb_integration_") as tmp:
        tmp_path = Path(tmp)
        extract_dir = tmp_path / "banana"
        with zipfile.ZipFile(banana_io, "r") as zf:
            zf.extractall(extract_dir)

        model2 = extract_dir / "model2.ldr"
        assert model2.is_file(), "Banana.io should contain model2.ldr"

        library_cfg = {
            "custom_packs": [str(fabuland_pack)] if fabuland_pack.is_dir() else [],
            "studio_custom_parts": str(studio_custom) if studio_custom.is_dir() else None,
            "studio_new_parts_updates": str(studio_updates) if studio_updates.is_dir() else None,
            "ldraw_roots": [str(studio_ldraw)],
            "ldconfig_paths": [str(studio_ldraw / "LDConfig.ldr")],
            "studio_color_definition": str(studio_colors) if studio_colors.is_file() else None,
        }

        session = WorkerSession(bpy, preview_dir=tmp_path / "preview")
        print("COMPUTE:", session.active_compute)
        assert session.active_compute["backend"] == "METAL", (
            f"Expected METAL GPU on Apple Silicon, got {session.active_compute}"
        )

        # 1. Load Banana.io model2.ldr and verify instancing + missing parts
        loaded = session.load_model(
            {
                "model_path": str(model2),
                "library": library_cfg,
                "realism": {
                    "stud_logos": True,
                    "bevel_mode": "subtle",
                    "micro_scratches": 0.25,
                    "fingerprints": 0.15,
                    "color_variation": True,
                },
            }
        )
        print("BANANA LOADED:", loaded)
        assert loaded["brick_count"] > 50, f"Expected >50 bricks, got {loaded['brick_count']}"
        assert loaded["unique_meshes"] < loaded["brick_count"], "Expected mesh instancing deduplication"
        assert loaded["missing_parts"] == [], f"Unexpected missing parts: {loaded['missing_parts']}"

        # 2. Apply Stage + verify worker-side DOF raycast hits a brick
        stage_cfg = {
            "camera": {
                **loaded["auto_camera"],
                "dof_enabled": True,
                "aperture_fstop": 2.8,
            },
            "lighting": {"preset_id": "studio_softbox", "rotation_deg": 25.0, "exposure": 1.0},
            "background": {"mode": "seamless", "shadow_catcher": True, "floor_roughness": 0.35},
            "realism": {
                "stud_logos": True,
                "bevel_mode": "subtle",
                "micro_scratches": 0.25,
                "fingerprints": 0.15,
                "color_variation": True,
            },
            "output": {
                "width": 640,
                "height": 360,
                "quality": "draft",
                "samples": 8,
                "format": "exr_multilayer",
                "export_png_layers": True,
            },
        }
        session.apply_stage(stage_cfg)
        hit = raycast_focus_from_uv(bpy, session.scene, 0.5, 0.5)
        print("RAYCAST CENTER:", hit)
        assert hit["hit"] is True, f"Expected center raycast to hit Banana model: {hit}"
        assert hit["distance"] > 0.05

        # 3. Render Multi-Layer EXR + Photoshop-ready split PNG layers on Metal GPU
        exr_out = tmp_path / "out" / "banana_render.exr"
        render_res = session.render_final(
            {
                "stage": stage_cfg,
                "output_path": str(exr_out),
            }
        )
        print("RENDER RESULT:", render_res)
        assert exr_out.is_file() and exr_out.stat().st_size > 10_000, "EXR output missing or too small"
        layers_dir = exr_out.parent / "banana_render_layers"
        assert (layers_dir / "beauty.png").is_file(), "Missing split beauty PNG layer"
        assert (layers_dir / "ambient_occlusion.png").is_file(), "Missing split AO PNG layer"
        assert (layers_dir / "depth.png").is_file(), "Missing split depth PNG layer"

        # 4. Verify Fabuland CustomParts 3 pack loads cleanly with zero missing parts
        if fabuland_pack.is_dir():
            fab_ldr = tmp_path / "fabuland_test.ldr"
            fab_ldr.write_text(
                "0 Fabuland Test\n"
                "1 14 0 0 0 1 0 0 0 1 0 0 0 1 u9150p01c01.dat\n",
                encoding="utf-8",
            )
            fab_loaded = session.load_model({"model_path": str(fab_ldr), "library": library_cfg})
            print("FABULAND LOADED:", fab_loaded)
            assert fab_loaded["brick_count"] == 1
            assert fab_loaded["unique_meshes"] == 1
            assert fab_loaded["missing_parts"] == [], f"Fabuland missing parts: {fab_loaded['missing_parts']}"

        print("ALL BLENDER METAL INTEGRATION TESTS PASSED!")


if __name__ == "__main__":
    main()
