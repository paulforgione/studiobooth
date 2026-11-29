# Studio Booth

A cross-platform desktop companion application (macOS, Windows, Linux) for staging, lighting, and photorealistically rendering BrickLink Studio models using GPU-accelerated Blender Cycles.

## Language

**Model**:
A read-only source brick file (`.io`, `.ldr`, or `.mpd`) opened in Studio Booth for staging and rendering.
_Avoid_: Scene, project, file

**Stage**:
The user's complete photographic setup around a Model, comprising camera framing and depth of field, lighting environment, backdrop, floor, material realism settings, and output settings.
_Avoid_: Scene, booth config, workspace

**Stage Preset**:
A saved, reusable Stage configuration (lighting, backdrop, floor, realism, and quality settings) that can be applied across Models.
_Avoid_: Template, profile

**Render**:
A single photorealistic output image (or multi-pass output set) produced by executing Cycles on a Model and a Stage.
_Avoid_: Take, output, shot

**Render Job**:
An immutable snapshot of a Model, a Stage, and an output destination scheduled inside the Render Queue.
_Avoid_: Queue item, task

**Render Queue**:
A persistent, ordered list of Render Jobs executed sequentially in the background using the system's exclusive GPU render slot.
_Avoid_: Batch list, spool

**Part Library**:
An ordered, case-insensitively indexed set of brick geometry sources—spanning embedded `.io` parts, user-registered Custom Part Packs, BrickLink Studio's libraries (custom parts, incremental updates, official/unofficial parts), or a standalone LDraw library—searched to assemble a Model.
_Avoid_: LDraw folder, parts path

**Custom Part Pack**:
A user-registered collection of third-party or custom brick geometry (such as Fabuland or Bionicle packs), imported from a `.zip` archive or linked from a folder, added to the Part Library search order.
_Avoid_: Mod, asset pack

**Lighting Environment**:
An HDRI panorama or studio light rig that illuminates the Stage, sourced from built-in presets, a local BrickLink Studio installation's `.hdr` files, or user-supplied `.hdr`/`.exr` files.
_Avoid_: Skybox, world shader

**Compute Device**:
The local hardware backend selected by Blender Cycles to accelerate rendering (Metal, OptiX, CUDA, HIP/HIP-RT, oneAPI, or CPU fallback).
_Avoid_: GPU mode, engine
