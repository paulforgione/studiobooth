import React, { useEffect, useRef, useState } from "react";
import {
  Box,
  Crosshair,
  FolderOpen,
  Layers,
  Pause,
  Plus,
  RotateCcw,
  Square,
  SlidersHorizontal,
} from "lucide-react";
import { useBoothStore } from "../../store/useBoothStore";

interface BoothViewportProps {
  onOpenModelPicker: () => void;
  onCameraChange: (interactive: boolean) => void;
  onRaycastFocus: (u: number, v: number) => void;
  onCancelRender: () => void;
  onPauseQueueToStage: () => void;
}

interface CameraBasis {
  cx: number;
  cy: number;
  cz: number;
  fx: number;
  fy: number;
  fz: number;
  rx: number;
  ry: number;
  rz: number;
  ux: number;
  uy: number;
  uz: number;
  focalPx: number;
  orthoPxPerMeter: number;
  orthographic: boolean;
  halfW: number;
  halfH: number;
}

/** Build exact Blender-matching camera projection basis (`sensor_fit = AUTO`, 36mm sensor). */
function buildCameraBasis(
  cam: {
    target: [number, number, number];
    distance: number;
    azimuth_deg: number;
    elevation_deg: number;
    focal_length_mm: number;
    orthographic: boolean;
  },
  w: number,
  h: number
): CameraBasis {
  const az = (cam.azimuth_deg * Math.PI) / 180;
  const el = (cam.elevation_deg * Math.PI) / 180;
  const cx = cam.target[0] + cam.distance * Math.cos(el) * Math.cos(az);
  const cy = cam.target[1] + cam.distance * Math.cos(el) * Math.sin(az);
  const cz = cam.target[2] + cam.distance * Math.sin(el);

  // Forward unit vector (camera -> target)
  let fx = cam.target[0] - cx;
  let fy = cam.target[1] - cy;
  let fz = cam.target[2] - cz;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;

  // Right = normalize(forward x worldUp(0,0,1))
  let rx = fy;
  let ry = -fx;
  const rz = 0;
  const rl = Math.hypot(rx, ry) || 1;
  rx /= rl;
  ry /= rl;

  // Up = right x forward
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  const maxDim = Math.max(w, h);
  const focalPx = (cam.focal_length_mm / 36.0) * maxDim;
  const orthoScale = Math.max(0.02, cam.distance * (36.0 / cam.focal_length_mm) * 0.85);
  const orthoPxPerMeter = maxDim / orthoScale;

  return {
    cx,
    cy,
    cz,
    fx,
    fy,
    fz,
    rx,
    ry,
    rz,
    ux,
    uy,
    uz,
    focalPx,
    orthoPxPerMeter,
    orthographic: cam.orthographic,
    halfW: w * 0.5,
    halfH: h * 0.5,
  };
}

function projectFast(
  x: number,
  y: number,
  z: number,
  b: CameraBasis,
  out: [number, number]
): boolean {
  const dx = x - b.cx;
  const dy = y - b.cy;
  const dz = z - b.cz;
  const zDepth = dx * b.fx + dy * b.fy + dz * b.fz;
  if (!b.orthographic && zDepth <= 0.004) return false;
  const xCam = dx * b.rx + dy * b.ry;
  const yCam = dx * b.ux + dy * b.uy + dz * b.uz;
  if (b.orthographic) {
    out[0] = b.halfW + xCam * b.orthoPxPerMeter;
    out[1] = b.halfH - yCam * b.orthoPxPerMeter;
  } else {
    const invZ = b.focalPx / zDepth;
    out[0] = b.halfW + xCam * invZ;
    out[1] = b.halfH - yCam * invZ;
  }
  return true;
}

export const BoothViewport: React.FC<BoothViewportProps> = ({
  onOpenModelPicker,
  onCameraChange,
  onRaycastFocus,
  onCancelRender,
  onPauseQueueToStage,
}) => {
  const model = useBoothStore((s) => s.model);
  const loadingModel = useBoothStore((s) => s.loadingModel);
  const stage = useBoothStore((s) => s.stage);
  const setStage = useBoothStore((s) => s.setStage);
  const previewFrame = useBoothStore((s) => s.previewFrame);
  const fallbackThumb = useBoothStore((s) => s.fallbackThumbnailUrl);
  const wireframeSegments = useBoothStore((s) => s.wireframeSegments);
  const progress = useBoothStore((s) => s.progress);
  const queue = useBoothStore((s) => s.queue);
  const history = useBoothStore((s) => s.history);
  const viewMode = useBoothStore((s) => s.viewMode);
  const setViewMode = useBoothStore((s) => s.setViewMode);
  const selectedHistoryId = useBoothStore((s) => s.selectedHistoryId);
  const compareAId = useBoothStore((s) => s.compareAId);
  const compareBId = useBoothStore((s) => s.compareBId);
  const dofPickMode = useBoothStore((s) => s.dofPickMode);
  const setDofPickMode = useBoothStore((s) => s.setDofPickMode);
  const dofReticle = useBoothStore((s) => s.dofReticle);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 960, height: 540 });

  const dragStateRef = useRef<{
    active: boolean;
    mode: "orbit" | "pan";
    lastX: number;
    lastY: number;
    moved: boolean;
    pointerId: number | null;
  }>({ active: false, mode: "orbit", lastX: 0, lastY: 0, moved: false, pointerId: null });
  const [isDragging, setIsDragging] = useState(false);
  const [dragMode, setDragMode] = useState<"orbit" | "pan">("orbit");
  const [spaceHeld, setSpaceHeld] = useState(false);
  const spaceHeldRef = useRef(false);
  const [wipePercent, setWipePercent] = useState(50);
  const draggingWipeRef = useRef(false);
  const wheelEndTimerRef = useRef<number | null>(null);
  const frameSizeRef = useRef({ w: 960, h: 540 });
  const onCameraChangeRef = useRef(onCameraChange);
  onCameraChangeRef.current = onCameraChange;
  const hasModelRef = useRef(false);
  hasModelRef.current = Boolean(model) && viewMode === "live";

  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" && e.key !== " ") return;
      if (!hasModelRef.current || isEditableTarget(e.target)) return;
      // Prevent Space from activating a previously focused toolbar button or scrolling
      e.preventDefault();
      if (!spaceHeldRef.current) {
        spaceHeldRef.current = true;
        setSpaceHeld(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space" && e.key !== " ") return;
      if (spaceHeldRef.current) {
        spaceHeldRef.current = false;
        setSpaceHeld(false);
      }
    };
    const onBlur = () => {
      if (spaceHeldRef.current) {
        spaceHeldRef.current = false;
        setSpaceHeld(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (wheelEndTimerRef.current) {
        window.clearTimeout(wheelEndTimerRef.current);
      }
    };
  }, []);

  const isQueueRendering = queue.active_job_id !== null;

  // Measure viewport container so the frame rectangle ALWAYS matches the exact output aspect ratio
  // (preventing any zoom jump between low-res drag frames, refine frames, and settled renders!)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setStageSize({ width: r.width, height: r.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const outputAspect = Math.max(0.2, stage.output.width / Math.max(1, stage.output.height));
  const availW = Math.max(160, stageSize.width - 40);
  const availH = Math.max(120, stageSize.height - 40);
  let frameW = availW;
  let frameH = frameW / outputAspect;
  if (frameH > availH) {
    frameH = availH;
    frameW = frameH * outputAspect;
  }
  frameSizeRef.current = { w: Math.max(1, frameW), h: Math.max(1, frameH) };

  // Draw crisp 60fps per-piece 3D brick wireframe geometry (from ldr_tools Type 2 edges) while dragging
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = Math.max(1, Math.floor(frameW));
    const h = Math.max(1, Math.floor(frameH));
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (!model || !isDragging) return;

    const basis = buildCameraBasis(stage.camera, w, h);
    const p0: [number, number] = [0, 0];
    const p1: [number, number] = [0, 0];

    if (wireframeSegments && wireframeSegments.length >= 6) {
      ctx.strokeStyle = "rgba(62, 174, 230, 0.88)";
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      const len = wireframeSegments.length;
      for (let i = 0; i < len; i += 6) {
        if (
          projectFast(
            wireframeSegments[i],
            wireframeSegments[i + 1],
            wireframeSegments[i + 2],
            basis,
            p0
          ) &&
          projectFast(
            wireframeSegments[i + 3],
            wireframeSegments[i + 4],
            wireframeSegments[i + 5],
            basis,
            p1
          )
        ) {
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
        }
      }
      ctx.stroke();
    } else {
      // Fallback if wireframe buffer is still loading
      const [x0, y0, z0] = model.bboxMin;
      const [x1, y1, z1] = model.bboxMax;
      const corners: [number, number, number][] = [
        [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
        [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
      ];
      const edges: [number, number][] = [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [4, 5], [5, 6], [6, 7], [7, 4],
        [0, 4], [1, 5], [2, 6], [3, 7],
      ];
      ctx.strokeStyle = "rgba(62, 174, 230, 0.78)";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (const [a, b] of edges) {
        if (
          projectFast(corners[a][0], corners[a][1], corners[a][2], basis, p0) &&
          projectFast(corners[b][0], corners[b][1], corners[b][2], basis, p1)
        ) {
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
        }
      }
      ctx.stroke();
    }

    // Subtle Studio-blue orbit pivot reticle
    if (projectFast(stage.camera.target[0], stage.camera.target[1], stage.camera.target[2], basis, p0)) {
      ctx.strokeStyle = "rgba(139, 217, 255, 0.94)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(p0[0], p0[1], 4.5, 0, Math.PI * 2);
      ctx.moveTo(p0[0] - 8, p0[1]);
      ctx.lineTo(p0[0] + 8, p0[1]);
      ctx.moveTo(p0[0], p0[1] - 8);
      ctx.lineTo(p0[0], p0[1] + 8);
      ctx.stroke();
    }
  }, [isDragging, model, stage.camera, wireframeSegments, frameW, frameH]);

  const applyDragMove = (clientX: number, clientY: number) => {
    if (!dragStateRef.current.active) return;
    const dx = clientX - dragStateRef.current.lastX;
    const dy = clientY - dragStateRef.current.lastY;
    dragStateRef.current.lastX = clientX;
    dragStateRef.current.lastY = clientY;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      dragStateRef.current.moved = true;
    }

    setStage((prev) => {
      if (dragStateRef.current.mode === "orbit") {
        return {
          ...prev,
          camera: {
            ...prev.camera,
            preset_id: "custom",
            auto_fit: false,
            azimuth_deg: (prev.camera.azimuth_deg - dx * 0.45) % 360,
            elevation_deg: Math.max(-85, Math.min(85, prev.camera.elevation_deg + dy * 0.35)),
          },
        };
      }
      // Screen-aligned camera pan using exact Blender camera basis (tracks 1:1 under cursor)
      const basis = buildCameraBasis(prev.camera, frameSizeRef.current.w, frameSizeRef.current.h);
      const worldPerPx = prev.camera.orthographic
        ? 1 / Math.max(1e-4, basis.orthoPxPerMeter)
        : prev.camera.distance / Math.max(1, basis.focalPx);
      return {
        ...prev,
        camera: {
          ...prev.camera,
          preset_id: "custom",
          auto_fit: false,
          target: [
            prev.camera.target[0] + (-dx * basis.rx + dy * basis.ux) * worldPerPx,
            prev.camera.target[1] + (-dx * basis.ry + dy * basis.uy) * worldPerPx,
            prev.camera.target[2] + (-dx * basis.rz + dy * basis.uz) * worldPerPx,
          ],
        },
      };
    });
  };

  const finishDrag = () => {
    if (!dragStateRef.current.active) return;
    const didMove = dragStateRef.current.moved;
    dragStateRef.current.active = false;
    dragStateRef.current.moved = false;
    dragStateRef.current.pointerId = null;
    setIsDragging(false);
    if (didMove) {
      onCameraChangeRef.current(false);
    }
  };

  // Window-level listeners ensure right-click / two-finger click-and-hold drags on macOS WKWebView
  // stay rock-steady even outside the canvas bounds or when button 2 isn't pointer-captured.
  useEffect(() => {
    const onWinPointerMove = (e: PointerEvent) => {
      if (!dragStateRef.current.active) return;
      if (e.buttons === 0) {
        finishDrag();
        return;
      }
      applyDragMove(e.clientX, e.clientY);
    };
    const onWinPointerUp = () => finishDrag();
    window.addEventListener("pointermove", onWinPointerMove);
    window.addEventListener("pointerup", onWinPointerUp);
    window.addEventListener("pointercancel", onWinPointerUp);
    window.addEventListener("blur", onWinPointerUp);
    return () => {
      window.removeEventListener("pointermove", onWinPointerMove);
      window.removeEventListener("pointerup", onWinPointerUp);
      window.removeEventListener("pointercancel", onWinPointerUp);
      window.removeEventListener("blur", onWinPointerUp);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!model || isQueueRendering) return;
    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
    }
    if (dofPickMode && e.button === 0 && !spaceHeldRef.current && !e.ctrlKey && !e.shiftKey) {
      const rect = e.currentTarget.getBoundingClientRect();
      const u = (e.clientX - rect.left) / Math.max(1, rect.width);
      const v = (e.clientY - rect.top) / Math.max(1, rect.height);
      onRaycastFocus(u, v);
      setDofPickMode(false);
      return;
    }

    // BrickLink Studio macOS trackpad & mouse navigation:
    // - Space + drag (or middle-click / Shift + right-drag): Pan camera
    // - 2-finger click & drag (right-click / Ctrl + left-click): Rotate (orbit) camera
    // - Plain 1-finger click & drag: No-op (selection marquee in Studio; not needed in Booth)
    let mode: "orbit" | "pan" | null = null;
    if (spaceHeldRef.current || e.button === 1 || (e.shiftKey && e.button === 2)) {
      mode = "pan";
    } else if (e.button === 2 || (e.ctrlKey && e.button === 0)) {
      mode = "orbit";
    }
    if (mode === null) return;

    if (wheelEndTimerRef.current) {
      window.clearTimeout(wheelEndTimerRef.current);
      wheelEndTimerRef.current = null;
    }
    if (e.button === 0) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Fallback handled by window pointer listeners
      }
    }
    dragStateRef.current = {
      active: true,
      mode,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
      pointerId: e.pointerId,
    };
    setDragMode(mode);
    setIsDragging(true);
  };

  const handlePointerUp = () => {
    finishDrag();
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!model || isQueueRendering) return;
    e.preventDefault();
    setIsDragging(true);

    const factor = e.deltaY > 0 ? 1.08 : 0.92;
    setStage((prev) => ({
      ...prev,
      camera: {
        ...prev.camera,
        preset_id: "custom",
        auto_fit: false,
        distance: Math.max(0.05, Math.min(20, prev.camera.distance * factor)),
      },
    }));

    if (dragStateRef.current.active) {
      dragStateRef.current.moved = true;
      return;
    }

    if (wheelEndTimerRef.current) {
      window.clearTimeout(wheelEndTimerRef.current);
    }
    wheelEndTimerRef.current = window.setTimeout(() => {
      wheelEndTimerRef.current = null;
      if (!dragStateRef.current.active) {
        setIsDragging(false);
        onCameraChange(false);
      }
    }, 260);
  };

  const handleResetAutoFit = () => {
    if (!model) return;
    setStage((prev) => ({
      ...prev,
      camera: {
        ...prev.camera,
        preset_id: "auto",
        auto_fit: false,
        ...(model.autoCamera ?? {}),
      },
    }));
    setTimeout(() => onCameraChange(false), 20);
  };

  // --- Compare A/B Split-Screen Wipe View ---
  if (viewMode === "compare") {
    const itemA = history.find((h) => h.id === compareAId);
    const itemB = history.find((h) => h.id === compareBId);
    if (itemA && itemB) {
      return (
        <div
          ref={stageRef}
          className="viewport-stage"
          onPointerMove={(e) => {
            if (!draggingWipeRef.current) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const pct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
            setWipePercent(Math.max(2, Math.min(98, pct)));
          }}
          onPointerUp={() => {
            draggingWipeRef.current = false;
          }}
        >
          <div className="viewport-hud-top">
            <div className="hud-pill">
              <SlidersHorizontal size={13} />
              <strong>A/B Compare</strong>
              <span>
                A: {itemA.samples} spp ({itemA.elapsed_seconds}s) vs B: {itemB.samples} spp (
                {itemB.elapsed_seconds}s)
              </span>
            </div>
            <button
              className="btn btn-sm"
              style={{ pointerEvents: "auto" }}
              onClick={() => setViewMode("live")}
            >
              Return to Live Stage
            </button>
          </div>
          <div className="compare-container">
            <div className="compare-layer">
              <img src={itemB.preview_image_path} alt="Render B" />
            </div>
            <div
              className="compare-layer"
              style={{ clipPath: `inset(0 ${100 - wipePercent}% 0 0)` }}
            >
              <img src={itemA.preview_image_path} alt="Render A" />
            </div>
            <div
              className="compare-divider"
              style={{ left: `${wipePercent}%` }}
              onPointerDown={() => {
                draggingWipeRef.current = true;
              }}
            >
              <div className="compare-handle">↔</div>
            </div>
          </div>
        </div>
      );
    }
  }

  // --- Single History Render Inspection View ---
  if (viewMode === "history" && selectedHistoryId) {
    const item = history.find((h) => h.id === selectedHistoryId);
    if (item) {
      return (
        <div ref={stageRef} className="viewport-stage">
          <div className="viewport-hud-top">
            <div className="hud-pill">
              <Layers size={13} />
              <strong>{item.model_name}</strong>
              <span className="tabular">
                {item.width}×{item.height} · {item.samples} spp · {item.elapsed_seconds}s
              </span>
            </div>
            <button
              className="btn btn-sm"
              style={{ pointerEvents: "auto" }}
              onClick={() => setViewMode("live")}
            >
              Back to Live Stage
            </button>
          </div>
          <div className="viewport-frame-wrap" style={{ width: frameW, height: frameH }}>
            <img
              className={`viewport-image ${
                stage.background.mode === "transparent" ? "viewport-checker" : ""
              }`}
              src={item.preview_image_path}
              alt={item.model_name}
            />
          </div>
        </div>
      );
    }
  }

  const displaySrc = previewFrame?.preview_url || fallbackThumb;
  const showProgressBar =
    isQueueRendering || loadingModel || (progress !== null && progress.percent < 100);
  const fileName = model
    ? model.sourcePath.split(/[\\/]/).pop() || model.modelName
    : "Untitled Stage";

  return (
    <div className="viewport-column">
      {/* Studio Document Tab Bar */}
      <div className="doc-tab-bar">
        <div className="doc-tabs-left">
          <div className="doc-tab" title={model?.sourcePath || "No model loaded"}>
            <Box size={13} color="var(--accent)" />
            <span>{fileName}</span>
            {model && (
              <span className="doc-tab-meta tabular">
                {model.brickCount.toLocaleString()} pcs ({model.uniqueMeshes} unique)
              </span>
            )}
          </div>
          <button
            className="doc-tab-add"
            onClick={onOpenModelPicker}
            title="Open another model (.io / .ldr / .mpd)"
          >
            <Plus size={14} />
          </button>
        </div>

        <div className="doc-tab-right">
          {model && (
            <div className="cycles-status-chip">
              <span
                className={`cycles-pulse ${
                  !isQueueRendering && previewFrame?.tier === "settled" ? "settled" : ""
                }`}
              />
              {isQueueRendering ? (
                <span>
                  <strong>Queue Rendering</strong> (preview paused)
                </span>
              ) : previewFrame ? (
                <span className="tabular">
                  <strong>Cycles</strong> {previewFrame.tier} · {previewFrame.samples} spp ·{" "}
                  {previewFrame.elapsed_ms} ms
                </span>
              ) : (
                <span>{loadingModel ? "Building brick geometry..." : "Ready"}</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Neutral Slate Workbench */}
      <div ref={stageRef} className={`viewport-stage ${!model && !loadingModel ? "is-empty" : ""}`}>
        {model && (
          <div className="viewport-corner-tools">
            {stage.camera.dof_enabled && !isQueueRendering && (
              <button
                className={`btn btn-sm ${dofPickMode ? "btn-primary" : ""}`}
                onClick={() => setDofPickMode(!dofPickMode)}
                title="Click any brick in the viewport to set exact DOF focus distance"
              >
                <Crosshair size={12} />
                {dofPickMode ? "Click a brick..." : "Pick Focus"}
              </button>
            )}
            <button
              className="btn btn-sm"
              onClick={handleResetAutoFit}
              title="Reset camera to Auto 3/4 Fit"
            >
              <RotateCcw size={12} />
              Fit
            </button>
          </div>
        )}

        {!model && !loadingModel ? (
          <div className="empty-dropzone">
            <div className="empty-icon-ring">
              <FolderOpen size={24} />
            </div>
            <h2>Open or drop a BrickLink Studio model</h2>
            <p>
              Drop a <code>.io</code>, <code>.ldr</code>, or <code>.mpd</code> model anywhere in
              this window — or drop a <code>.hdr</code>/<code>.exr</code> environment or{" "}
              <code>.zip</code> Custom Part Pack.
            </p>
            <button className="btn btn-primary" onClick={onOpenModelPicker}>
              <FolderOpen size={14} />
              Open Model
            </button>
          </div>
        ) : (
          <div className="viewport-frame-wrap" style={{ width: frameW, height: frameH }}>
            {displaySrc && (
              <img
                className={`viewport-image ${
                  stage.background.mode === "transparent" ? "viewport-checker" : ""
                }`}
                style={{ opacity: isDragging ? 0.42 : 1, transition: "opacity 100ms ease" }}
                src={displaySrc}
                alt={model?.modelName || "Preview"}
                draggable={false}
              />
            )}
            <canvas
              ref={canvasRef}
              className={`viewport-overlay-canvas ${
                isDragging ? (dragMode === "pan" ? "panning" : "dragging") : ""
              } ${!isDragging && spaceHeld ? "space-pan" : ""} ${dofPickMode ? "dof-pick" : ""}`}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onContextMenu={(e) => e.preventDefault()}
              onMouseDown={(e) => {
                if (e.button === 1 || e.button === 2) e.preventDefault();
              }}
              onWheel={handleWheel}
            />
            {dofReticle && stage.camera.dof_enabled && (
              <div
                className="dof-reticle"
                style={{ left: `${dofReticle.u * 100}%`, top: `${dofReticle.v * 100}%` }}
                title={`Focused on ${dofReticle.partName} (${dofReticle.distance.toFixed(3)} m)`}
              />
            )}
          </div>
        )}

        {showProgressBar && (
          <div className="render-progress-bar">
            <div className="field-inline">
              <span style={{ fontWeight: 500 }}>
                {progress?.phase || (loadingModel ? "Extracting & building model..." : "Rendering...")}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {progress?.remaining && (
                  <span className="tabular" style={{ color: "var(--text-secondary)", fontSize: 11 }}>
                    ETA {progress.remaining}
                  </span>
                )}
                <span className="tabular" style={{ fontSize: 11 }}>
                  {progress?.percent ?? 0}%
                </span>
                {isQueueRendering && (
                  <>
                    <button className="btn btn-sm" onClick={onPauseQueueToStage}>
                      <Pause size={11} />
                      Pause to Stage
                    </button>
                    <button className="btn btn-sm btn-danger" onClick={onCancelRender}>
                      <Square size={11} />
                      Cancel
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progress?.percent ?? 15}%` }} />
            </div>
          </div>
        )}
      </div>

      {/* Studio Workbench Status Footer */}
      <div className="workbench-statusbar">
        <div className="statusbar-group tabular">
          <span className="statusbar-item">
            <span className="statusbar-key">Output</span>
            {stage.output.width}×{stage.output.height}
          </span>
          <span className="statusbar-item">
            <span className="statusbar-key">Lens</span>
            {stage.camera.orthographic ? "Orthographic" : `${stage.camera.focal_length_mm}mm`}
          </span>
          {model && (
            <span className="statusbar-item">
              <span className="statusbar-key">Angle</span>
              {Math.round(stage.camera.azimuth_deg)}° / {Math.round(stage.camera.elevation_deg)}°
            </span>
          )}
        </div>
        <div className="statusbar-group">
          <span>2-Finger / Right-Drag: Rotate</span>
          <span>Space + Drag: Pan</span>
          <span>Scroll: Zoom</span>
        </div>
      </div>
    </div>
  );
};
