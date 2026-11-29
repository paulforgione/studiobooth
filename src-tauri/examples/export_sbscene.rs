use std::path::{Path, PathBuf};

use studio_booth_lib::domain::{AppSettings, CustomPartPack, RealismSettings};
use studio_booth_lib::io_archive::prepare_model;
use studio_booth_lib::ldr_geometry::build_sbscene_with_ldr_tools;
use studio_booth_lib::part_library::discover_studio_paths;

/// Small helper binary/example for CLI benchmarking & end-to-end Blender verification of ldr_tools.
fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 2 {
        eprintln!("Usage: export_sbscene <model.io|.ldr> [custom_pack_dir]");
        std::process::exit(1);
    }
    let model_path = Path::new(&args[1]);
    let mut settings = AppSettings::default();
    if let Some(pack_dir) = args.get(2) {
        settings.custom_part_packs.push(CustomPartPack {
            id: "cli_pack".into(),
            name: "CLI Pack".into(),
            path: pack_dir.clone(),
            managed: false,
            enabled: true,
        });
    }
    let discovered = discover_studio_paths(&settings);
    let extracted = prepare_model(model_path).expect("Failed to extract model");
    let built = build_sbscene_with_ldr_tools(
        &extracted,
        &settings,
        &discovered,
        &RealismSettings::default(),
    )
    .expect("Failed to build .sbscene via ldr_tools");
    println!("{}", built.sbscene_path.display());
    // Keep extracted temp_dir alive so Blender can read the .sbscene + textures
    let _ = PathBuf::from(&extracted.ldr_entry_path);
}
