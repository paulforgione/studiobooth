import React from "react";
import { Pause, Play, Square, Trash2, X } from "lucide-react";
import { useBoothStore } from "../../store/useBoothStore";

interface QueueDrawerProps {
  onStartQueue: () => void;
  onPauseQueue: () => void;
  onCancelActive: () => void;
  onRemoveJob: (id: string) => void;
  onClearCompleted: () => void;
}

export const QueueDrawer: React.FC<QueueDrawerProps> = ({
  onStartQueue,
  onPauseQueue,
  onCancelActive,
  onRemoveJob,
  onClearCompleted,
}) => {
  const open = useBoothStore((s) => s.queueDrawerOpen);
  const setOpen = useBoothStore((s) => s.setQueueDrawerOpen);
  const queue = useBoothStore((s) => s.queue);

  if (!open) return null;

  const pendingCount = queue.jobs.filter((j) => j.status === "pending").length;
  const isRunning = queue.active_job_id !== null;

  return (
    <aside className="queue-drawer">
      <div className="modal-header">
        <div>
          <strong style={{ fontSize: 13 }}>Render Queue</strong>
          <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
            {pendingCount} pending · Persisted across restarts
          </div>
        </div>
        <button className="btn btn-ghost" onClick={() => setOpen(false)}>
          <X size={14} />
        </button>
      </div>

      <div style={{ padding: "9px 10px", display: "flex", gap: 6, borderBottom: "1px solid var(--border-subtle)" }}>
        {isRunning ? (
          <>
            <button className="btn btn-sm" style={{ flex: 1 }} onClick={onPauseQueue}>
              <Pause size={11} />
              Pause to Stage
            </button>
            <button className="btn btn-sm btn-danger" onClick={onCancelActive}>
              <Square size={11} />
              Cancel
            </button>
          </>
        ) : (
          <button
            className="btn btn-sm btn-primary"
            style={{ flex: 1 }}
            disabled={pendingCount === 0}
            onClick={onStartQueue}
          >
            <Play size={11} />
            Run Queue ({pendingCount})
          </button>
        )}
        <button className="btn btn-sm" onClick={onClearCompleted} title="Clear finished jobs">
          Clear Done
        </button>
      </div>

      <div className="queue-list">
        {queue.jobs.length === 0 ? (
          <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)", fontSize: 12 }}>
            No render jobs queued yet. Click <strong>Add to Queue</strong> to snapshot camera angles
            or multiple models.
          </div>
        ) : (
          queue.jobs.map((job) => (
            <div key={job.id} className={`queue-item ${job.status === "running" ? "running" : ""}`}>
              <div className="field-inline">
                <strong style={{ fontSize: 12 }}>{job.model_name}</strong>
                <span className={`status-pill status-${job.status}`}>{job.status}</span>
              </div>
              <div className="tabular" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                {job.stage.output.width}×{job.stage.output.height} · {job.stage.output.samples} spp ·{" "}
                {job.stage.output.format.toUpperCase()}
              </div>
              <div
                className="mono"
                style={{
                  fontSize: 10,
                  color: "var(--text-muted)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
                title={job.output_path}
              >
                {job.output_path.split(/[\\/]/).pop()}
              </div>
              {job.error && (
                <div style={{ fontSize: 11, color: "#ffa6a6" }}>{job.error}</div>
              )}
              <div className="field-inline" style={{ marginTop: 2 }}>
                <span className="tabular" style={{ fontSize: 10, color: "var(--text-muted)" }}>
                  {job.elapsed_seconds != null ? `${job.elapsed_seconds}s` : ""}
                </span>
                {job.status !== "running" && (
                  <button
                    className="btn btn-ghost"
                    style={{ height: 22, padding: "0 6px" }}
                    onClick={() => onRemoveJob(job.id)}
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
};
