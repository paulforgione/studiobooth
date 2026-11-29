# Non-Sandboxed Direct Installers Instead of App Store Sandboxing

Studio Booth is distributed via non-sandboxed direct desktop installers (Developer ID-signed, Hardened Runtime notarized `.dmg` on macOS, plus direct Windows and Linux installers) rather than OS App Store sandboxed builds. Spawning an external Blender process, compiling GPU compute kernels (Metal/OptiX/CUDA/HIP/oneAPI), and reading BrickLink Studio's global part libraries, HDRIs, and user Custom Part Packs conflict with strict App Store sandboxing.
