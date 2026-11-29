# Exclusive Single GPU Render Slot Between Live Preview and Render Queue

Studio Booth enforces a single active Cycles Compute Device slot: when the Render Queue is executing a Render Job, the live staging preview pauses (displaying live progressive frames of the active job instead, with a "Pause Queue to Stage" toggle) rather than running concurrent preview and final-render Blender processes. Running two Cycles GPU workers simultaneously on large 10,000+ brick Models risks VRAM exhaustion and severe system stuttering on 8–16 GB Apple Silicon and consumer discrete GPUs.
