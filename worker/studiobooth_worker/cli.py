"""CLI entrypoint invoked by Blender: `blender --background --python cli.py -- ...`."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

# Ensure worker/ root is importable when Blender invokes this script directly by file path.
_WORKER_ROOT = Path(__file__).resolve().parent.parent
if str(_WORKER_ROOT) not in sys.path:
    sys.path.insert(0, str(_WORKER_ROOT))


def _parse_blender_args(argv: list[str]) -> list[str]:
    if "--" in argv:
        return argv[argv.index("--") + 1 :]
    return []


def main(argv: list[str] | None = None) -> int:
    import bpy  # type: ignore[import-not-found]

    from studiobooth_worker.session import WorkerSession

    parser = argparse.ArgumentParser(prog="studiobooth-worker")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--worker", action="store_true", help="Run persistent NDJSON IPC server")
    mode.add_argument("--render-once", action="store_true", help="Run a single render job and exit")
    parser.add_argument("--config", type=str, help="JSON config path for --render-once")
    parser.add_argument("--preview-dir", type=str, help="Directory for atomic preview frames")

    raw_args = _parse_blender_args(argv if argv is not None else sys.argv)
    args = parser.parse_args(raw_args)

    preview_dir = Path(args.preview_dir) if args.preview_dir else None
    session = WorkerSession(bpy, preview_dir=preview_dir)

    if args.worker:
        session.run_ipc_loop()
        return 0

    if not args.config:
        parser.error("--config is required with --render-once")
    cfg = json.loads(Path(args.config).read_text(encoding="utf-8"))
    session.render_final(cfg)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
