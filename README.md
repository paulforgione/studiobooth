<p align="left">
  <img src="./src-tauri/icons/icon.png" width="72" height="72" alt="Studio Booth app icon" />
</p>

# Studio Booth

A cross-platform (macOS, Windows, Linux) desktop companion application for staging, lighting, and photorealistically rendering BrickLink Studio models (`.io`, `.ldr`, `.mpd`) using GPU-accelerated **Blender Cycles** (**Metal**, **OptiX**, **CUDA**, **HIP / HIP-RT**, **oneAPI**, and **CPU**).

## Key Features

- **Universal GPU Acceleration:** Auto-detects the fastest available Cycles backend (`OPTIX` → `CUDA` → `HIP` [+HIP-RT on Blender 5.0+] → `ONEAPI` → `METAL` → `CPU`) with OpenImageDenoise (OIDN) and optional OptiX denoising.
- **WYSIWYG Live Cycles Preview:** Persistent headless Blender worker streaming adaptive progressive frames alongside a 60fps orbit/pan/zoom bounding-box overlay and worker-side `scene.ray_cast()` click-to-focus Depth of Field.
- **Full `.io` & Custom Part Pack Fidelity:** Native Rust extraction of unencrypted and legacy ZipCrypto `.io` archives, BrickLink-to-LDraw color mapping, inline `PE_TEX_INFO` UV decals, multi-camera `model.lxfml` selection, and case-insensitive multi-layer Part Library indexing (including `.zip` import or folder linking for community packs like Fabuland).
- **Persistent Render Queue & Multi-Pass Compositing:** Immutable Render Job snapshots persisted across restarts, exclusive GPU slot coordination, session A/B Split-Screen Wipe comparison, Multi-Layer OpenEXR (Beauty, Shadow Catcher, AO, Depth/Mist, Cryptomatte), and optional Photoshop-ready split PNG layers.
- **Lightweight Direct Installers:** Auto-detects existing Blender 4.2+–5.x installations or downloads a SHA-256-verified headless Blender build on demand.

## Architecture & Docs

- Domain vocabulary: [`GLOSSARY.md`](./GLOSSARY.md)
- Architecture Decision Records: [`docs/adr/`](./docs/adr/)

## Development

```bash
# 1. Install frontend dependencies
npm install

# 2. Run Python worker unit tests
cd worker && uv run pytest tests/unit -v

# 3. Run Rust core unit & integration tests
cd src-tauri && cargo test

# 4. Run frontend typecheck & unit tests
npm run typecheck && npm test

# 5. Run Studio Booth in development mode
npm run tauri dev

# 6. Build macOS DMG bundle
npm run tauri build -- --bundles dmg
```

## License

GPLv3 — see [`LICENSE`](./LICENSE) and [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md).
