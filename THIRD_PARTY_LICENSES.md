# Third-Party Licenses & Attributions

Studio Booth is licensed under the **GNU General Public License v3.0 (GPLv3)** (see `LICENSE`).

## External Runtimes (Not Bundled)

- **Blender** — Licensed under GPLv2+ / GPLv3 (`https://www.blender.org/about/license/`). Studio Booth invokes a user-installed or user-downloaded official Blender binary externally and does not redistribute Blender inside the Studio Booth installer.
- **BrickLink Studio & Local Part Libraries / HDRIs** — Studio Booth reads locally installed BrickLink Studio parts (`ldraw/`, `CustomParts/`, `NewParts/Updates/`) and local HDRIs at runtime only and does not redistribute any BrickLink or LEGO assets.
- **LDraw Parts Library** — Official LDraw parts (optionally downloaded by the user on demand from `library.ldraw.org`) are licensed under **CC BY 4.0** by the LDraw.org contributors.

## Core Open-Source Libraries

- **`ldr_tools`** (`ScanMountGoat/ldr_tools_blender`, Rust LDraw geometry, vertex welding, edge splitting, slope detection & `PE_TEX_INFO` library) — MIT
- **Tauri v2** (`tauri`, `tauri-plugin-dialog`, `tauri-plugin-opener`) — MIT / Apache-2.0
- **Rust Ecosystem** (`serde`, `tokio`, `zip`, `quick-xml`, `walkdir`, `notify`, `reqwest`, `sha2`, `directories`, `chrono`, `uuid`, `thiserror`) — MIT / Apache-2.0
- **Frontend Ecosystem** (`react`, `react-dom`, `zustand`, `lucide-react`, `vite`, `vitest`) — MIT / ISC

## Trademark Notice

LEGO® is a trademark of the LEGO Group of companies. BrickLink® and Studio are trademarks of BrickLink Limited / the LEGO Group. Studio Booth is an independent, unofficial open-source companion tool and is not sponsored, authorized, or endorsed by the LEGO Group or BrickLink.
