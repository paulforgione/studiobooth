import { describe, expect, it } from "vitest";
import { convertLxfmlCameraToOrbit, useBoothStore } from "./useBoothStore";

describe("useBoothStore & camera helpers", () => {
  it("converts BrickLink Studio model.lxfml camera to spherical orbit", () => {
    const orbit = convertLxfmlCameraToOrbit(
      {
        id: "0",
        name: "Studio Camera 1",
        orthographic: false,
        field_of_view: 24.67,
        distance_cm: 185.18,
        transformation: [
          -0.677, 0.0, 0.735, 0.479, 0.757, 0.442, -0.557, 0.652, -0.513, -103.2, 125.7, -100.7,
        ],
      },
      [0, 0, 0]
    );
    expect(orbit.preset_id).toBe("0");
    expect(orbit.distance).toBeGreaterThan(1.5);
    expect(orbit.focal_length_mm).toBeGreaterThan(40);
    expect(orbit.focal_length_mm).toBeLessThan(70);
  });

  it("toggles A/B split-screen compare selection cleanly", () => {
    const store = useBoothStore.getState();
    store.toggleCompareItem("render_1");
    expect(useBoothStore.getState().compareAId).toBe("render_1");
    expect(useBoothStore.getState().compareBId).toBeNull();

    store.toggleCompareItem("render_2");
    expect(useBoothStore.getState().compareAId).toBe("render_1");
    expect(useBoothStore.getState().compareBId).toBe("render_2");
    expect(useBoothStore.getState().viewMode).toBe("compare");
  });
});
