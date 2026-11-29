import React from "react";
import { Cpu, Download, FolderPlus, PackagePlus, Trash2, X } from "lucide-react";
import { useBoothStore } from "../../store/useBoothStore";
import type { AppSettings } from "../../types";

interface SettingsModalProps {
  onSaveSettings: (settings: AppSettings) => void;
  onImportPackZip: () => void;
  onLinkPackFolder: () => void;
  onRemovePack: (id: string) => void;
  onPickBlenderPath: () => void;
  onDownloadBlender: () => void;
  onDownloadLdraw: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  onSaveSettings,
  onImportPackZip,
  onLinkPackFolder,
  onRemovePack,
  onPickBlenderPath,
  onDownloadBlender,
  onDownloadLdraw,
}) => {
  const open = useBoothStore((s) => s.settingsOpen);
  const setOpen = useBoothStore((s) => s.setSettingsOpen);
  const settings = useBoothStore((s) => s.settings);
  const blender = useBoothStore((s) => s.blender);
  const discovered = useBoothStore((s) => s.discovered);
  const devices = useBoothStore((s) => s.computeDevices);
  const downloadStatus = useBoothStore((s) => s.downloadStatus);

  if (!open || !settings) return null;

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <strong style={{ fontSize: 14 }}>Studio Booth Settings</strong>
          <button className="btn btn-ghost" onClick={() => setOpen(false)}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          {/* Compute Device & Denoiser */}
          <section className="field-row">
            <div className="field-inline">
              <strong style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <Cpu size={14} color="var(--accent)" /> Cycles Compute Device
              </strong>
            </div>
            <div className="field-inline">
              <label style={{ fontSize: 12, color: "var(--text-secondary)" }}>GPU Backend</label>
              <select
                value={settings.compute_backend}
                onChange={(e) =>
                  onSaveSettings({ ...settings, compute_backend: e.target.value })
                }
              >
                <option value="AUTO">Auto-Select Fastest (Recommended)</option>
                <option value="OPTIX">NVIDIA OptiX (RT Cores)</option>
                <option value="CUDA">NVIDIA CUDA</option>
                <option value="HIP">AMD HIP / HIP-RT</option>
                <option value="ONEAPI">Intel oneAPI (Arc)</option>
                <option value="METAL">Apple Silicon Metal</option>
                <option value="CPU">CPU Fallback</option>
              </select>
            </div>
            <div className="field-inline">
              <label style={{ fontSize: 12, color: "var(--text-secondary)" }}>Denoiser</label>
              <select
                value={settings.denoiser}
                onChange={(e) => onSaveSettings({ ...settings, denoiser: e.target.value })}
              >
                <option value="OIDN">OpenImageDenoise (OIDN — Universal Default)</option>
                <option value="OPTIX">NVIDIA OptiX Denoiser (RTX Only)</option>
              </select>
            </div>
            {devices.length > 0 && (
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                Detected: {devices.map((d) => `${d.name} [${d.backend}]`).join(" · ")}
              </div>
            )}
          </section>

          {/* Blender Runtime */}
          <section className="field-row" style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 14 }}>
            <strong>Blender Runtime (4.2+ through 5.x)</strong>
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              {blender ? (
                <>
                  Active: <strong>Blender {blender.version}</strong>{" "}
                  {blender.managed ? "(Managed Download)" : "(Installed)"}
                  <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                    {blender.path}
                  </div>
                </>
              ) : (
                "No Blender installation detected yet."
              )}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn" onClick={onPickBlenderPath}>
                Locate Blender Executable...
              </button>
              <button
                className="btn btn-primary"
                disabled={Boolean(downloadStatus)}
                onClick={onDownloadBlender}
              >
                <Download size={13} />
                Download Managed Blender
              </button>
            </div>
          </section>

          {/* Part Library & Custom Part Packs */}
          <section className="field-row" style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 14 }}>
            <div className="field-inline">
              <strong>Custom Part Packs (Fabuland, Bionicle, Decals)</strong>
              <div style={{ display: "flex", gap: 6 }}>
                <button className="btn btn-sm" onClick={onImportPackZip}>
                  <PackagePlus size={12} />
                  Import .zip Pack
                </button>
                <button className="btn btn-sm" onClick={onLinkPackFolder}>
                  <FolderPlus size={12} />
                  Link Folder
                </button>
              </div>
            </div>

            {settings.custom_part_packs.length === 0 ? (
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                No Custom Part Packs added yet. Packs are searched case-insensitively before
                Studio&apos;s built-in libraries.
              </div>
            ) : (
              settings.custom_part_packs.map((pack) => (
                <div
                  key={pack.id}
                  className="field-inline"
                  style={{
                    background: "var(--bg-input)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "var(--radius-sm)",
                    padding: "7px 10px",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 500, fontSize: 12 }}>
                      {pack.name}{" "}
                      <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
                        ({pack.managed ? "Imported .zip" : "Linked Folder"})
                      </span>
                    </div>
                    <div
                      className="mono"
                      style={{
                        fontSize: 10,
                        color: "var(--text-muted)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        maxWidth: 450,
                      }}
                    >
                      {pack.path}
                    </div>
                  </div>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => onRemovePack(pack.id)}
                    title="Remove pack"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))
            )}

            <div
              style={{
                fontSize: 11,
                color: "var(--text-muted)",
                background: "var(--bg-input)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-sm)",
                padding: "9px 11px",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <div style={{ color: "var(--text-secondary)" }}>
                <strong>Auto-Discovered Studio Libraries</strong>
              </div>
              <div className="mono">
                LDraw: {discovered?.studio_ldraw_dir || discovered?.standalone_ldraw_dir || "Not found"}
              </div>
              <div className="mono">
                Studio CustomParts: {discovered?.studio_custom_parts_dir || "Not found"}
              </div>
              <div className="mono">
                Studio Updates: {discovered?.studio_new_parts_updates_dir || "Not found"}
              </div>
              <div className="mono">
                Studio HDRIs: {discovered?.studio_hdris.length ?? 0} discovered
              </div>
              <div style={{ marginTop: 4 }}>
                <button
                  className="btn btn-sm"
                  disabled={Boolean(downloadStatus)}
                  onClick={onDownloadLdraw}
                >
                  <Download size={12} />
                  Download Official LDraw complete.zip (Fallback)
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
