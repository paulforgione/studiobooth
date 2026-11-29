"""NDJSON IPC framing between the Rust WorkerBridge and the headless Blender worker.

All structured messages emitted by the worker on stdout are prefixed with IPC_PREFIX so
Blender's own diagnostic/Cycles stdout lines can be parsed separately without corrupting JSON.
"""

from __future__ import annotations

import json
import sys
import threading
from queue import Empty, Queue
from typing import Any

IPC_PREFIX = "[STUDIOBOOTH_IPC] "


def emit_event(event: str, payload: dict[str, Any] | None = None, req_id: str | None = None) -> None:
    """Write a framed JSON event line to stdout and flush immediately."""
    msg: dict[str, Any] = {"event": event}
    if req_id is not None:
        msg["req_id"] = req_id
    if payload is not None:
        msg["payload"] = payload
    line = IPC_PREFIX + json.dumps(msg, separators=(",", ":"))
    sys.stdout.write(line + "\n")
    sys.stdout.flush()


def parse_command_line(raw_line: str) -> dict[str, Any] | None:
    """Parse a single NDJSON command line from stdin."""
    stripped = raw_line.strip()
    if not stripped:
        return None
    try:
        data = json.loads(stripped)
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


class StdinCommandReader:
    """Background daemon thread reading NDJSON commands from stdin without blocking renders."""

    def __init__(self) -> None:
        self._queue: Queue[dict[str, Any] | None] = Queue()
        self._latest_preview_seq: int = 0
        self._cancel_requested = threading.Event()
        self._lock = threading.Lock()
        self._thread = threading.Thread(target=self._run, name="SBStdinReader", daemon=True)

    def start(self) -> None:
        self._thread.start()

    def _run(self) -> None:
        for raw in sys.stdin:
            cmd = parse_command_line(raw)
            if cmd is None:
                continue
            action = cmd.get("cmd")
            if action == "cancel":
                self._cancel_requested.set()
            elif action in ("render_preview", "update_stage"):
                with self._lock:
                    self._latest_preview_seq += 1
                    cmd["_seq"] = self._latest_preview_seq
            self._queue.put(cmd)
        # EOF on stdin -> signal clean shutdown
        self._queue.put(None)

    def next_command(self, timeout: float | None = None) -> dict[str, Any] | None:
        try:
            return self._queue.get(timeout=timeout)
        except Empty:
            return {"cmd": "__timeout__"}

    def has_newer_preview(self, seq: int) -> bool:
        with self._lock:
            return self._latest_preview_seq > seq

    def has_pending_commands(self) -> bool:
        return not self._queue.empty()

    def clear_cancel(self) -> None:
        self._cancel_requested.clear()

    def is_cancelled(self) -> bool:
        return self._cancel_requested.is_set()
