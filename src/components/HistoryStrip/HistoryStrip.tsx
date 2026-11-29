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
      <div
        style={{
          minWidth: 118,
          display: "flex",
          flexDirection: "column",
          gap: 5,
          paddingRight: 8,
          borderRight: "1px solid var(--border)",
        }}
      >
        <span style={{ fontSize: 11, fontWeight: 600, color: "var(--text-secondary)" }}>
          Session Renders
        </span>
        <button
          className={`btn ${viewMode === "live" ? "btn-primary" : ""}`}
          style={{ height: 24, fontSize: 11 }}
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
          Completed Renders from this session appear here for instant inspection and A/B Split-Screen
          Wipe comparison.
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
                <span className="tabular">{item.samples}spp</span>
                <div style={{ display: "flex", gap: 4 }}>
                  <button
                    style={{
                      border: "none",
                      background: isCompA || isCompB ? "var(--accent)" : "transparent",
                      color: isCompA || isCompB ? "#121214" : "var(--text-secondary)",
                      borderRadius: 3,
                      padding: "0 3px",
                      cursor: "pointer",
                      fontSize: 9,
                      fontWeight: 700,
                    }}
                    title="Select for A/B Split-Screen Wipe comparison"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCompareItem(item.id);
                    }}
                  >
                    {isCompA ? "A" : isCompB ? "B" : <SlidersHorizontal size={10} />}
                  </button>
                  <button
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "var(--text-secondary)",
                      cursor: "pointer",
                      padding: 0,
                    }}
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
