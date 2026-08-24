const COMMANDS: &[&str] = &[
    "model_status",
    "start_download",
    "cancel_download",
    "delete_model",
    "synthesize",
    "cancel_synthesis",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .build();
}
