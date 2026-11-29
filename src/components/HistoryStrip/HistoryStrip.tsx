import React from "react";
import { ExternalLink, Eye, SlidersHorizontal } from "lucide-react";
import { useBoothStore } from "../../store/useBoothStore";

interface HistoryStripProps {
  onRevealOutput: (path: string) => void;
}

export const HistoryStrip: React.FC<HistoryStripProps> = ({ onRevealOutput }) => {
  const history = useBoothStore((s) => s.history);
  const viewMode = useBoothStore((s) => s.viewMode);
  const setViewMode = useBoothStore((s) => s.setViewMode);
  const selectedHistoryId = useBoothStore((s) => s.selectedHistoryId);
  const selectHistoryItem = useBoothStore((s) => s.selectHistoryItem);
  const compareAId = useBoothStore((s) => s.compareAId);
  const compareBId = useBoothStore((s) => s.compareBId);
  const toggleCompareItem = useBoothStore((s) => s.toggleCompareItem);

  return (
    <div className="history-strip">
      <div className="history-header-col">
        <span style={{ fontSize: 11, fontWeight: 600, color: "var(--text-secondary)" }}>
          Session Renders
        </span>
        <button
          className={`btn btn-sm ${viewMode === "live" ? "btn-primary" : ""}`}
          onClick={() => setViewMode("live")}
        >
          <Eye size={11} />
          Live Stage
        </button>
        <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
          {compareAId && !compareBId
            ? "Pick 2nd for A/B..."
            : `${history.length} render${history.length === 1 ? "" : "s"}`}
        </span>
      </div>

      {history.length === 0 ? (
        <div style={{ color: "var(--text-muted)", fontSize: 12, paddingLeft: 8 }}>
          Completed renders from this session appear here for instant inspection and A/B split-screen
          comparison.
        </div>
      ) : (
        history.map((item) => {
          const isSelected = viewMode === "history" && selectedHistoryId === item.id;
          const isCompA = compareAId === item.id;
          const isCompB = compareBId === item.id;
          return (
            <div
              key={item.id}
              className={`history-card ${isSelected || isCompA || isCompB ? "active" : ""}`}
              onClick={() => selectHistoryItem(item.id)}
              title={`${item.model_name} (${item.width}x${item.height}, ${item.samples} spp)`}
            >
              <img src={item.preview_image_path} alt={item.model_name} />
              <div className="history-card-meta">
                <span className="tabular">{item.samples} spp</span>
                <div style={{ display: "flex", gap: 3 }}>
                  <button
                    className={`history-icon-btn ${isCompA || isCompB ? "selected" : ""}`}
                    title="Select for A/B Split-Screen Wipe comparison"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCompareItem(item.id);
                    }}
                  >
                    {isCompA ? "A" : isCompB ? "B" : <SlidersHorizontal size={10} />}
                  </button>
                  <button
                    className="history-icon-btn"
                    title="Reveal in file manager"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRevealOutput(item.output_path);
                    }}
                  >
                    <ExternalLink size={10} />
                  </button>
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
};
