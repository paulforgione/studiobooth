import React, { useEffect, useRef, useState } from "react";
import {
  Crosshair,
  FolderOpen,
  Layers,
  Pause,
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

/** Project a 3D point in Blender Z-up space onto 2D viewport canvas coordinates using spherical camera. */
function projectPoint(
  pt: [number, number, number],
  cam: {
    target: [number, number, number];
    distance: number;
    azimuth_deg: number;
    elevation_deg: number;
    focal_length_mm: number;
  },
  w: number,
  h: number
): [number, number] | null {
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
  let rz = 0;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl;
  ry /= rl;

  // Up = right x forward
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  const dx = pt[0] - cx;
  const dy = pt[1] - cy;
  const dz = pt[2] - cz;

  const zDepth = dx * fx + dy * fy + dz * fz;
  if (zDepth <= 0.005) return null;

  const xCam = dx * rx + dy * ry + dz * rz;
  const yCam = dx * ux + dy * uy + dz * uz;

  const sensorW = 36.0;
  const aspect = w / Math.max(1, h);
  const focalPx = (cam.focal_length_mm / sensorW) * (aspect >= 1 ? w : h * aspect);
  const sx = w * 0.5 + (xCam / zDepth) * focalPx;
  const sy = h * 0.5 - (yCam / zDepth) * focalPx;
  return [sx, sy];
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

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    mode: "orbit" | "pan";
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({ active: false, mode: "orbit", lastX: 0, lastY: 0, moved: false });
  const [isDragging, setIsDragging] = useState(false);
  const [wipePercent, setWipePercent] = useState(50);
  const draggingWipeRef = useRef(false);
  const lastInteractiveEmitRef = useRef(0);
  const settleTimerRef = useRef<number | null>(null);

  const isQueueRendering = queue.active_job_id !== null;

  // Draw lightweight 60fps 3D bounding-box + orbit pivot overlay while dragging
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    if (!model || !isDragging) return;

    const [x0, y0, z0] = model.bboxMin;
    const [x1, y1, z1] = model.bboxMax;
    const corners: [number, number, number][] = [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ];
    const edges: [number, number][] = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];

    const projected = corners.map((c) => projectPoint(c, stage.camera, rect.width, rect.height));
    ctx.strokeStyle = "rgba(245, 158, 11, 0.72)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (const [a, b] of edges) {
      const pa = projected[a];
      const pb = projected[b];
      if (pa && pb) {
        ctx.moveTo(pa[0], pa[1]);
        ctx.lineTo(pb[0], pb[1]);
      }
    }
    ctx.stroke();

    // Draw orbit pivot crosshair
    const pivot = projectPoint(stage.camera.target, stage.camera, rect.width, rect.height);
    if (pivot) {
      ctx.strokeStyle = "rgba(251, 191, 36, 0.9)";
      ctx.beginPath();
      ctx.arc(pivot[0], pivot[1], 5, 0, Math.PI * 2);
      ctx.moveTo(pivot[0] - 9, pivot[1]);
      ctx.lineTo(pivot[0] + 9, pivot[1]);
      ctx.moveTo(pivot[0], pivot[1] - 9);
      ctx.lineTo(pivot[0], pivot[1] + 9);
      ctx.stroke();
    }
  }, [isDragging, model, stage.camera]);

  const scheduleInteractivePreview = () => {
    const now = performance.now();
    if (now - lastInteractiveEmitRef.current > 95) {
      lastInteractiveEmitRef.current = now;
      onCameraChange(true);
    }
    if (settleTimerRef.current) {
      window.clearTimeout(settleTimerRef.current);
    }
    settleTimerRef.current = window.setTimeout(() => {
      onCameraChange(false);
    }, 160);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!model || isQueueRendering) return;
    if (dofPickMode) {
      const rect = e.currentTarget.getBoundingClientRect();
      const u = (e.clientX - rect.left) / Math.max(1, rect.width);
      const v = (e.clientY - rect.top) / Math.max(1, rect.height);
      onRaycastFocus(u, v);
      setDofPickMode(false);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      mode: e.shiftKey || e.button === 1 ? "pan" : "orbit",
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.lastX;
    const dy = e.clientY - dragStateRef.current.lastY;
    dragStateRef.current.lastX = e.clientX;
    dragStateRef.current.lastY = e.clientY;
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
      // Pan along camera right/up vectors
      const panScale = prev.camera.distance * 0.0018;
      const az = (prev.camera.azimuth_deg * Math.PI) / 180;
      const rightX = -Math.sin(az);
      const rightY = Math.cos(az);
      return {
        ...prev,
        camera: {
          ...prev.camera,
          preset_id: "custom",
          auto_fit: false,
          target: [
            prev.camera.target[0] - dx * panScale * rightX,
            prev.camera.target[1] - dx * panScale * rightY,
            prev.camera.target[2] + dy * panScale,
          ],
        },
      };
    });
    scheduleInteractivePreview();
  };

  const handlePointerUp = () => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
    if (dragStateRef.current.moved) {
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = window.setTimeout(() => onCameraChange(false), 120);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!model || isQueueRendering) return;
    e.preventDefault();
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
    scheduleInteractivePreview();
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
            <button className="btn" onClick={() => setViewMode("live")}>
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
        <div className="viewport-stage">
          <div className="viewport-hud-top">
            <div className="hud-pill">
              <Layers size={13} />
              <strong>{item.model_name}</strong>
              <span className="tabular">
                {item.width}×{item.height} · {item.samples} spp · {item.elapsed_seconds}s
              </span>
            </div>
            <button className="btn" onClick={() => setViewMode("live")}>
              Back to Live Stage
            </button>
          </div>
          <img
            className={`viewport-image ${stage.background.mode === "transparent" ? "viewport-checker" : ""}`}
            src={item.preview_image_path}
            alt={item.model_name}
          />
        </div>
      );
    }
  }

  const displaySrc = previewFrame?.preview_url || fallbackThumb;

  return (
    <div className="viewport-stage">
      {model && (
        <div className="viewport-hud-top">
          <div className="hud-pill">
            {isQueueRendering ? (
              <>
                <strong>GPU Slot: Render Queue</strong>
                <span>Preview paused while rendering</span>
              </>
            ) : previewFrame ? (
              <>
                <strong>Cycles Live</strong>
                <span className="tabular">
                  {previewFrame.tier} · {previewFrame.samples} spp · {previewFrame.elapsed_ms} ms
                </span>
              </>
            ) : (
              <span>{loadingModel ? "Building brick geometry..." : "Staging ready"}</span>
            )}
          </div>
          <div style={{ display: "flex", gap: 6, pointerEvents: "auto" }}>
            {stage.camera.dof_enabled && !isQueueRendering && (
              <button
                className={`btn ${dofPickMode ? "btn-primary" : ""}`}
                onClick={() => setDofPickMode(!dofPickMode)}
                title="Click any brick in the viewport to set exact DOF focus distance"
              >
                <Crosshair size={13} />
                {dofPickMode ? "Click a Brick..." : "Pick Focus"}
              </button>
            )}
            <button className="btn" onClick={handleResetAutoFit} title="Reset to 3/4 Auto Fit">
              <RotateCcw size={13} />
              Fit
            </button>
          </div>
        </div>
      )}

      {!model && !loadingModel ? (
        <div className="empty-dropzone">
          <FolderOpen size={34} color="#f59e0b" />
          <h2>Open a BrickLink Studio Model</h2>
          <p>
            Load a <code>.io</code>, <code>.ldr</code>, or <code>.mpd</code> model to stage it in
            real-time GPU-accelerated Blender Cycles—supporting custom decals, flexed parts, and
            Custom Part Packs.
          </p>
          <button className="btn btn-primary" onClick={onOpenModelPicker}>
            <FolderOpen size={14} />
            Open Model (.io / .ldr / .mpd)
          </button>
        </div>
      ) : (
        <div className="viewport-frame-wrap" style={{ width: "92%", height: "88%" }}>
          {displaySrc && (
            <img
              className={`viewport-image ${
                stage.background.mode === "transparent" ? "viewport-checker" : ""
              }`}
              src={displaySrc}
              alt={model?.modelName || "Preview"}
              draggable={false}
            />
          )}
          <canvas
            ref={canvasRef}
            className={`viewport-overlay-canvas ${isDragging ? "dragging" : ""} ${
              dofPickMode ? "dof-pick" : ""
            }`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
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

      {(isQueueRendering || loadingModel || (progress && progress.percent < 100)) && (
        <div className="render-progress-bar">
          <div className="field-inline">
            <span style={{ fontWeight: 500 }}>
              {progress?.phase || (loadingModel ? "Extracting & Building Model..." : "Rendering...")}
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
                  <button className="btn" onClick={onPauseQueueToStage}>
                    <Pause size={12} />
                    Pause Queue to Stage
                  </button>
                  <button className="btn btn-danger" onClick={onCancelRender}>
                    <Square size={12} />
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
  );
};
