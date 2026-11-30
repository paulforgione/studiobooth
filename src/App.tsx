import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Apple,
  Crosshair,
  ExternalLink,
  FolderOpen,
  ListOrdered,
  Moon,
  RotateCcw,
  Settings,
  Sun,
  Upload,
} from "lucide-react";

import { api } from "./api/tauriBridge";
import { StatusBanners } from "./components/Banners/StatusBanners";
import { DevCopyEditor } from "./components/DevCopyEditor/DevCopyEditor";
import { HistoryStrip } from "./components/HistoryStrip/HistoryStrip";
import { StageInspector } from "./components/Inspector/StageInspector";
import { QueueDrawer } from "./components/QueueDrawer/QueueDrawer";
import { SettingsModal } from "./components/SettingsModal/SettingsModal";
import { BoothViewport } from "./components/Viewport/BoothViewport";
import { useBoothStore } from "./store/useBoothStore";
import type {
  AppSettings,
  ComputeDeviceInfo,
  PreviewFrameEvent,
  RenderHistoryItem,
  RenderQueueState,
  StudioCamera,
  WorkerProgressEvent,
} from "./types";

const KOFI_URL = "https://ko-fi.com/pauliwhirl";
const SITE_URL = "https://studiobooth.app";

export const App: React.FC = () => {
  const store = useBoothStore();
  const previewDebounceRef = useRef<number | null>(null);
  const [dragHovering, setDragHovering] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof document !== "undefined" && document.documentElement.dataset.theme === "light") {
      return "light";
    }
    return "dark";
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => {
      try {
        if (!localStorage.getItem("sb_theme")) {
          setTheme(e.matches ? "dark" : "light");
        }
      } catch {
        // ignore storage errors
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      localStorage.setItem("sb_theme", next);
    } catch {
      // ignore
    }
  };

  const triggerPreview = useCallback((interactive: boolean) => {
    const state = useBoothStore.getState();
    if (!state.model || state.queue.active_job_id !== null) return;
    const send = () => {
      const latest = useBoothStore.getState();
      if (!latest.model) return;
      // Match preview aspect ratio cleanly to selected output resolution (max side 960px)
      const aspect = latest.stage.output.width / Math.max(1, latest.stage.output.height);
      const maxSide = 960;
      const vpW = aspect >= 1 ? maxSide : Math.max(240, Math.round(maxSide * aspect));
      const vpH = aspect >= 1 ? Math.max(240, Math.round(maxSide / aspect)) : maxSide;
      api.updateStagePreview(latest.stage, vpW, vpH, interactive).catch((err) => {
        useBoothStore.getState().setError(String(err));
      });
    };
    if (interactive) {
      send();
      return;
    }
    if (previewDebounceRef.current) {
      window.clearTimeout(previewDebounceRef.current);
    }
    previewDebounceRef.current = window.setTimeout(send, 80);
  }, []);

  const loadModelFromPath = useCallback(
    async (path: string, keepStage: boolean) => {
      const state = useBoothStore.getState();
      state.setLoadingModel(true);
      state.setError(null);
      try {
        const res = await api.openModel(path, state.stage.realism);
        const computeLabel = `${res.worker.compute.backend} · ${
          res.worker.compute.devices[0] || "Cycles"
        }`;
        const loaded = {
          sourcePath: res.extracted.source_path,
          modelName: res.extracted.model_name,
          cameras: res.extracted.cameras as StudioCamera[],
          brickCount: res.worker.brick_count,
          uniqueMeshes: res.worker.unique_meshes,
          bboxMin: res.worker.bbox_min,
          bboxMax: res.worker.bbox_max,
          rootOffset: res.worker.root_offset,
          missingParts: res.worker.missing_parts,
          wasEncrypted: res.extracted.was_encrypted,
          autoCamera: res.worker.auto_camera,
        };

        if (keepStage) {
          useBoothStore.setState((prev) => ({
            model: loaded,
            loadingModel: false,
            modelExternallyModified: false,
            activeComputeLabel: computeLabel,
            stage: prev.stage,
          }));
        } else {
          useBoothStore.getState().setModelLoaded(loaded, res.thumbnail_url, computeLabel);
        }

        // Load per-piece 3D wireframe geometry (from Rust ldr_tools) for 60fps orbit drag overlay
        if (res.wireframe_url) {
          fetch(res.wireframe_url)
            .then((r) => (r.ok ? r.arrayBuffer() : null))
            .then((buf) => {
              useBoothStore
                .getState()
                .setWireframeSegments(buf ? new Float32Array(buf) : null);
            })
            .catch(() => {
              useBoothStore.getState().setWireframeSegments(null);
            });
        } else {
          useBoothStore.getState().setWireframeSegments(null);
        }

        // Kick off initial Cycles progressive preview
        setTimeout(() => triggerPreview(false), 30);
      } catch (err) {
        useBoothStore.getState().setLoadingModel(false);
        useBoothStore.getState().setError(`Failed to open model: ${String(err)}`);
      }
    },
    [triggerPreview]
  );

  // Bootstrap app state & subscribe to Rust backend events
  useEffect(() => {
    let unlisteners: Array<() => void> = [];

    (async () => {
      try {
        const boot = await api.getBootstrapState();
        useBoothStore.getState().setBootstrap(boot);

        if (boot.blender) {
          api
            .probeComputeDevices()
            .then((devRes) => {
              const devs = (devRes.devices || []) as ComputeDeviceInfo[];
              useBoothStore.getState().setComputeDevices(devs);
              const rec = devs.find((d) => d.recommended) || devs[0];
              if (rec) {
                useBoothStore.setState({ activeComputeLabel: `${rec.backend} · ${rec.name}` });
              }
            })
            .catch(() => {});
        }

        unlisteners = await Promise.all([
          api.listenEvent<PreviewFrameEvent>("preview_frame", (frame) => {
            useBoothStore.getState().setPreviewFrame(frame);
          }),
          api.listenEvent<WorkerProgressEvent>("worker_progress", (prog) => {
            useBoothStore.getState().setProgress(prog.percent >= 100 ? null : prog);
          }),
          api.listenEvent<RenderQueueState>("queue_updated", (q) => {
            useBoothStore.getState().setQueue(q);
          }),
          api.listenEvent<RenderHistoryItem[]>("history_updated", (hist) => {
            useBoothStore.getState().setHistory(hist);
          }),
          api.listenEvent<{ path: string }>("model_file_changed", () => {
            useBoothStore.getState().setModelExternallyModified(true);
          }),
          api.listenEvent<{ target: string; phase: string; downloaded: number; total?: number }>(
            "download_progress",
            (dl) => {
              const pct = dl.total ? Math.round((dl.downloaded / dl.total) * 100) : null;
              useBoothStore.getState().setDownloadStatus({
                target: dl.target,
                phase: dl.phase,
                percent: pct,
              });
            }
          ),
          api.listenEvent<{ message: string }>("worker_error", (e) => {
            useBoothStore.getState().setError(e.message);
          }),
          api.onDragDrop(async (ev) => {
            if (ev.type === "enter" || ev.type === "over") {
              setDragHovering(true);
            } else if (ev.type === "leave") {
              setDragHovering(false);
            } else if (ev.type === "drop") {
              setDragHovering(false);
              const first = ev.paths[0];
              if (!first) return;
              const lower = first.toLowerCase();
              if (lower.endsWith(".io") || lower.endsWith(".ldr") || lower.endsWith(".mpd")) {
                await loadModelFromPath(first, false);
              } else if (lower.endsWith(".hdr") || lower.endsWith(".exr")) {
                useBoothStore.getState().setStage((prev) => ({
                  ...prev,
                  lighting: { ...prev.lighting, preset_id: "custom", hdri_path: first },
                }));
                triggerPreview(false);
              } else if (lower.endsWith(".zip")) {
                try {
                  await api.importCustomPackZip(first);
                  const refreshed = await api.getBootstrapState();
                  useBoothStore.getState().setBootstrap(refreshed);
                  const openModel = useBoothStore.getState().model;
                  if (openModel) {
                    await loadModelFromPath(openModel.sourcePath, true);
                  }
                } catch (err) {
                  useBoothStore.getState().setError(`Failed to import pack: ${String(err)}`);
                }
              } else {
                useBoothStore
                  .getState()
                  .setError(
                    "Unsupported file. Drop a .io/.ldr/.mpd MOC, .hdr/.exr light, or .zip part pack."
                  );
              }
            }
          }),
        ]);
      } catch (err) {
        useBoothStore.getState().setError(`Initialization error: ${String(err)}`);
      }
    })();

    return () => {
      unlisteners.forEach((fn) => fn());
    };
  }, [loadModelFromPath, triggerPreview]);

  const handleOpenModelPicker = async () => {
    const picked = await api.pickModelFile();
    if (picked) {
      await loadModelFromPath(picked, false);
    }
  };

  const handleRaycastFocus = async (u: number, v: number) => {
    try {
      const res = await api.raycastFocus(u, v);
      if (res.hit && res.distance) {
        useBoothStore.getState().setDofReticle({
          u,
          v,
          partName: res.part_name || "Brick",
          distance: res.distance,
        });
        useBoothStore.getState().setStage((prev) => ({
          ...prev,
          camera: { ...prev.camera, dof_enabled: true, focus_distance: res.distance! },
        }));
        triggerPreview(false);
      }
    } catch (err) {
      useBoothStore.getState().setError(String(err));
    }
  };

  const handleEnqueue = async (autoStart: boolean) => {
    try {
      await api.enqueueRender(useBoothStore.getState().stage);
      if (autoStart) {
        await api.startQueue();
      } else {
        useBoothStore.getState().setQueueDrawerOpen(true);
      }
    } catch (err) {
      useBoothStore.getState().setError(String(err));
    }
  };

  const handleSaveSettings = async (newSettings: AppSettings) => {
    try {
      const res = await api.updateSettings(newSettings);
      useBoothStore.getState().setSettings(newSettings);
      useBoothStore.getState().setBlender(res.blender);
      const boot = await api.getBootstrapState();
      useBoothStore.getState().setBootstrap(boot);
    } catch (err) {
      useBoothStore.getState().setError(String(err));
    }
  };

  const handleDownloadBlender = async () => {
    try {
      const info = await api.downloadManagedBlender();
      useBoothStore.getState().setBlender(info);
      useBoothStore.getState().setDownloadStatus(null);
    } catch (err) {
      useBoothStore.getState().setDownloadStatus(null);
      useBoothStore.getState().setError(String(err));
    }
  };

  const handleDownloadLdraw = async () => {
    try {
      await api.downloadLdrawComplete();
      useBoothStore.getState().setDownloadStatus(null);
      const boot = await api.getBootstrapState();
      useBoothStore.getState().setBootstrap(boot);
    } catch (err) {
      useBoothStore.getState().setDownloadStatus(null);
      useBoothStore.getState().setError(String(err));
    }
  };

  const handleResetAutoFit = useCallback(() => {
    const state = useBoothStore.getState();
    if (!state.model) return;
    state.setStage((prev) => ({
      ...prev,
      camera: {
        ...prev.camera,
        preset_id: "auto",
        auto_fit: false,
        ...(state.model?.autoCamera ?? {}),
      },
    }));
    setTimeout(() => triggerPreview(false), 20);
  }, [triggerPreview]);

  const pendingJobs = store.queue.jobs.filter((j) => j.status === "pending").length;
  const isQueueRendering = store.queue.active_job_id !== null;

  return (
    <div
      className="app-shell"
      onContextMenu={(e) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") {
          e.preventDefault();
        }
      }}
    >
      {/* Studio Command Toolbar */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <img
              className="brand-icon"
              src="/brand-icon.png"
              alt=""
              width={30}
              height={30}
              draggable={false}
            />
            <div className="brand-text">
              <span className="brand-title">Studio Booth</span>
              <span className="brand-subtitle">GPU MOC Booth</span>
            </div>
          </div>

          <div className="toolbar-divider" />

          <button
            className="tool-btn"
            onClick={handleOpenModelPicker}
            title="Open a BrickLink Studio (.io) or LDraw (.ldr / .mpd) model"
          >
            <FolderOpen size={15} />
            <span>Open</span>
          </button>

          <button
            className="tool-btn"
            disabled={!store.model}
            onClick={handleResetAutoFit}
            title="Reset camera to Auto 3/4 Fit"
          >
            <RotateCcw size={15} />
            <span>Fit View</span>
          </button>

          <button
            className={`tool-btn ${store.dofPickMode ? "active" : ""}`}
            disabled={!store.model || isQueueRendering}
            onClick={() => {
              if (!store.stage.camera.dof_enabled) {
                store.setStage((prev) => ({
                  ...prev,
                  camera: { ...prev.camera, dof_enabled: true },
                }));
              }
              store.setDofPickMode(!store.dofPickMode);
            }}
            title="Click any brick in the viewport to lock Depth of Field focus"
          >
            <Crosshair size={15} />
            <span>Focus</span>
          </button>
        </div>

        <div className="topbar-actions">
          <div className="gpu-badge" title="Active Cycles GPU Compute Device">
            <span className="gpu-dot" aria-hidden="true" />
            <span>{store.activeComputeLabel}</span>
          </div>

          <div className="toolbar-divider" />

          <button
            className={`tool-btn ${store.queueDrawerOpen ? "active" : ""}`}
            onClick={() => store.setQueueDrawerOpen(!store.queueDrawerOpen)}
            title="Toggle Render Queue drawer"
          >
            <ListOrdered size={15} />
            <span>Queue</span>
            {pendingJobs > 0 && <span className="tool-badge tabular">{pendingJobs}</span>}
          </button>

          <button
            className="tool-btn"
            onClick={toggleTheme}
            title={`Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`}
          >
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            <span>{theme === "dark" ? "Light" : "Dark"}</span>
          </button>

          <button
            className={`tool-btn ${store.settingsOpen ? "active" : ""}`}
            onClick={() => store.setSettingsOpen(true)}
            title="Studio Booth Settings & Custom Part Packs"
          >
            <Settings size={15} />
            <span>Settings</span>
          </button>
        </div>
      </header>

      <StatusBanners
        onReloadModel={() => {
          if (store.model) loadModelFromPath(store.model.sourcePath, true);
        }}
        onDownloadBlender={handleDownloadBlender}
        onDownloadLdraw={handleDownloadLdraw}
      />

      {/* Main Split View */}
      <div className="workspace-body">
        <div className="left-column">
          <BoothViewport
            onOpenModelPicker={handleOpenModelPicker}
            onCameraChange={triggerPreview}
            onRaycastFocus={handleRaycastFocus}
            onCancelRender={() => api.cancelActiveRender().catch((e) => store.setError(String(e)))}
            onPauseQueueToStage={() => api.pauseQueue().catch((e) => store.setError(String(e)))}
          />
          <HistoryStrip
            onRevealOutput={(p) => api.revealInFileManager(p).catch(() => {})}
          />
        </div>

        <StageInspector
          onStageChanged={triggerPreview}
          onPickCustomHdri={async () => {
            const p = await api.pickHdriFile();
            if (p) {
              store.setStage((prev) => ({
                ...prev,
                lighting: { ...prev.lighting, preset_id: "custom", hdri_path: p },
              }));
              triggerPreview(false);
            }
          }}
          onPickOutputDir={async () => {
            const dir = await api.pickFolder("Select Render Output Folder");
            if (dir) {
              store.setStage((prev) => ({
                ...prev,
                output: { ...prev.output, output_dir: dir },
              }));
            }
          }}
          onRenderNow={() => handleEnqueue(true)}
          onAddToQueue={() => handleEnqueue(false)}
          onSavePreset={async (name) => {
            const updated = await api.saveStagePreset(name, useBoothStore.getState().stage);
            store.setPresets(updated);
          }}
          onDeletePreset={async (id) => {
            const updated = await api.deleteStagePreset(id);
            store.setPresets(updated);
          }}
        />

        <QueueDrawer
          onStartQueue={() => api.startQueue().catch((e) => store.setError(String(e)))}
          onPauseQueue={() => api.pauseQueue().catch((e) => store.setError(String(e)))}
          onCancelActive={() => api.cancelActiveRender().catch((e) => store.setError(String(e)))}
          onRemoveJob={(id) => api.removeQueueJob(id).catch((e) => store.setError(String(e)))}
          onClearCompleted={() => api.clearCompletedJobs().catch((e) => store.setError(String(e)))}
        />
      </div>

      {/* Bottom App Footer */}
      <footer className="app-footer">
        <div className="app-footer-left">
          <span>Studio Booth</span>
          <span className="app-footer-sep" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            className="app-footer-link"
            onClick={() => api.openExternalUrl(SITE_URL)}
            title="Visit studiobooth.app"
          >
            studiobooth.app
          </button>
        </div>

        <button
          type="button"
          className="cider-btn"
          onClick={() => api.openExternalUrl(KOFI_URL)}
          title="Support Studio Booth on Ko-fi"
        >
          <Apple size={13} className="cider-btn-icon" aria-hidden="true" />
          <span>Buy me a cider</span>
          <ExternalLink size={11} className="cider-btn-ext" aria-hidden="true" />
        </button>
      </footer>

      <SettingsModal
        onSaveSettings={handleSaveSettings}
        onImportPackZip={async () => {
          const z = await api.pickZipFile();
          if (z) {
            await api.importCustomPackZip(z);
            const boot = await api.getBootstrapState();
            store.setBootstrap(boot);
          }
        }}
        onLinkPackFolder={async () => {
          const dir = await api.pickFolder("Select Custom Part Pack Folder (e.g., Fabuland)");
          if (dir) {
            await api.linkCustomPackFolder(dir);
            const boot = await api.getBootstrapState();
            store.setBootstrap(boot);
          }
        }}
        onRemovePack={async (id) => {
          await api.removeCustomPack(id);
          const boot = await api.getBootstrapState();
          store.setBootstrap(boot);
        }}
        onPickBlenderPath={async () => {
          const exe = await api.pickExecutable("Select Blender Executable or Blender.app");
          if (exe && store.settings) {
            await handleSaveSettings({ ...store.settings, blender_path_override: exe });
          }
        }}
        onDownloadBlender={handleDownloadBlender}
        onDownloadLdraw={handleDownloadLdraw}
      />

      {dragHovering && (
        <div className="drop-overlay">
          <div className="drop-overlay-card">
            <div className="empty-icon-ring">
              <Upload size={24} />
            </div>
            <strong style={{ fontSize: 15 }}>Drop to open</strong>
            <span style={{ color: "var(--text-secondary)", fontSize: 12 }}>
              <code>.io</code> / <code>.ldr</code> / <code>.mpd</code> MOC · <code>.hdr</code> /{" "}
              <code>.exr</code> light · <code>.zip</code> part pack
            </span>
          </div>
        </div>
      )}

      {import.meta.env.DEV && <DevCopyEditor />}
    </div>
  );
};
