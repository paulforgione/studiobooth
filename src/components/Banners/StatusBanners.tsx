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
            Blender (4.2+–5.x) was not detected. Install Blender from blender.org or download a
            managed headless build.
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="btn btn-primary"
              style={{ height: 24 }}
              disabled={Boolean(downloadStatus)}
              onClick={onDownloadBlender}
            >
              <Download size={12} />
              Download Headless Blender
            </button>
            <button className="btn" style={{ height: 24 }} onClick={() => setSettingsOpen(true)}>
              <Settings size={12} />
              Locate Blender
            </button>
          </div>
        </div>
      )}

      {blender && !blender.supported && (
        <div className="banner banner-warning">
          <span>
            Detected Blender {blender.version}, which is outside the tested 4.2+–5.x range.
          </span>
          <button className="btn" style={{ height: 24 }} onClick={() => setSettingsOpen(true)}>
            Configure Blender
          </button>
        </div>
      )}

      {discovered && !hasLibrary && (
        <div className="banner banner-warning">
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <AlertTriangle size={14} />
            No BrickLink Studio or standalone LDraw Part Library found.
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="btn btn-primary"
              style={{ height: 24 }}
              disabled={Boolean(downloadStatus)}
              onClick={onDownloadLdraw}
            >
              <Download size={12} />
              Download Official LDraw complete.zip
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
            <strong>Model Updated on Disk</strong> — BrickLink Studio saved changes to{" "}
            <code>{model?.modelName}</code>.
          </span>
          <button className="btn btn-primary" style={{ height: 24 }} onClick={onReloadModel}>
            <RefreshCw size={12} />
            Reload Model (Keep Stage)
          </button>
        </div>
      )}

      {model && model.missingParts.length > 0 && (
        <div className="banner banner-warning" style={{ flexDirection: "column", alignItems: "stretch" }}>
          <div className="field-inline">
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <AlertTriangle size={14} />
              {model.missingParts.length} missing part{model.missingParts.length === 1 ? "" : "s"} in
              Part Library (e.g., Custom Part Pack not linked yet).
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                className="btn"
                style={{ height: 24 }}
                onClick={() => setShowMissingList((v) => !v)}
              >
                {showMissingList ? "Hide List" : "Show Parts"}
              </button>
              <button className="btn" style={{ height: 24 }} onClick={() => setSettingsOpen(true)}>
                Add Custom Part Pack
              </button>
            </div>
          </div>
          {showMissingList && (
            <div
              className="tabular"
              style={{
                fontSize: 11,
                padding: "6px 8px",
                background: "rgba(0,0,0,0.25)",
                borderRadius: 6,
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
