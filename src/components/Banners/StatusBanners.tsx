import React, { useState } from "react";
import { AlertTriangle, Download, RefreshCw, Settings, X } from "lucide-react";
import { useBoothStore } from "../../store/useBoothStore";

interface StatusBannersProps {
  onReloadModel: () => void;
  onDownloadBlender: () => void;
  onDownloadLdraw: () => void;
}

export const StatusBanners: React.FC<StatusBannersProps> = ({
  onReloadModel,
  onDownloadBlender,
  onDownloadLdraw,
}) => {
  const blender = useBoothStore((s) => s.blender);
  const discovered = useBoothStore((s) => s.discovered);
  const model = useBoothStore((s) => s.model);
  const modelChanged = useBoothStore((s) => s.modelExternallyModified);
  const downloadStatus = useBoothStore((s) => s.downloadStatus);
  const errorMessage = useBoothStore((s) => s.errorMessage);
  const setError = useBoothStore((s) => s.setError);
  const setSettingsOpen = useBoothStore((s) => s.setSettingsOpen);

  const [showMissingList, setShowMissingList] = useState(false);

  const hasLibrary = Boolean(discovered?.studio_ldraw_dir || discovered?.standalone_ldraw_dir);

  return (
    <div className="banners-stack">
      {errorMessage && (
        <div className="banner banner-error">
          <span>{errorMessage}</span>
          <button className="btn btn-ghost" style={{ height: 22 }} onClick={() => setError(null)}>
            <X size={13} />
          </button>
        </div>
      )}

      {downloadStatus && (
        <div className="banner banner-info">
          <span>
            {downloadStatus.phase}
            {downloadStatus.percent != null ? ` (${downloadStatus.percent}%)` : ""}
          </span>
        </div>
      )}

      {!blender && (
        <div className="banner banner-warning">
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <AlertTriangle size={14} />
            Blender 4.2+ not found. Studio Booth runs it silently for GPU rendering.
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="btn btn-primary"
              style={{ height: 24 }}
              disabled={Boolean(downloadStatus)}
              onClick={onDownloadBlender}
            >
              <Download size={12} />
              Install Blender
            </button>
            <button className="btn" style={{ height: 24 }} onClick={() => setSettingsOpen(true)}>
              <Settings size={12} />
              Locate
            </button>
          </div>
        </div>
      )}

      {blender && !blender.supported && (
        <div className="banner banner-warning">
          <span>
            Blender {blender.version} detected (4.2–5.x recommended).
          </span>
          <button className="btn" style={{ height: 24 }} onClick={() => setSettingsOpen(true)}>
            Settings
          </button>
        </div>
      )}

      {discovered && !hasLibrary && (
        <div className="banner banner-warning">
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <AlertTriangle size={14} />
            No BrickLink Studio or LDraw parts library found.
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="btn btn-primary"
              style={{ height: 24 }}
              disabled={Boolean(downloadStatus)}
              onClick={onDownloadLdraw}
            >
              <Download size={12} />
              Download LDraw
            </button>
            <button className="btn" style={{ height: 24 }} onClick={() => setSettingsOpen(true)}>
              Pick Folder
            </button>
          </div>
        </div>
      )}

      {modelChanged && (
        <div className="banner banner-info">
          <span>
            <strong>Changes detected</strong> — <code>{model?.modelName}</code> was saved in
            BrickLink Studio.
          </span>
          <button className="btn btn-primary" style={{ height: 24 }} onClick={onReloadModel}>
            <RefreshCw size={12} />
            Reload (Keep Stage)
          </button>
        </div>
      )}

      {model && model.missingParts.length > 0 && (
        <div className="banner banner-warning" style={{ flexDirection: "column", alignItems: "stretch" }}>
          <div className="field-inline">
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <AlertTriangle size={14} />
              {model.missingParts.length} missing part{model.missingParts.length === 1 ? "" : "s"} —
              link a custom part pack if needed.
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                className="btn"
                style={{ height: 24 }}
                onClick={() => setShowMissingList((v) => !v)}
              >
                {showMissingList ? "Hide" : "Show Parts"}
              </button>
              <button className="btn" style={{ height: 24 }} onClick={() => setSettingsOpen(true)}>
                Add Pack
              </button>
            </div>
          </div>
          {showMissingList && (
            <div
              className="mono"
              style={{
                fontSize: 11,
                padding: "6px 8px",
                background: "rgba(0,0,0,0.28)",
                borderRadius: 5,
                maxHeight: 90,
                overflowY: "auto",
              }}
            >
              {model.missingParts.join(", ")}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
