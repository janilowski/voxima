use tauri::{
    plugin::{Builder, TauriPlugin},
    Manager, Runtime,
};

pub use models::*;

#[cfg(not(target_os = "android"))]
mod desktop;
#[cfg(target_os = "android")]
mod mobile;

mod commands;
mod error;
mod models;

pub use error::{Error, Result};

#[cfg(not(target_os = "android"))]
use desktop::Kokoro;
#[cfg(target_os = "android")]
use mobile::Kokoro;

/// Extensions to [`tauri::App`], [`tauri::AppHandle`] and [`tauri::Window`] to access the kokoro APIs.
pub trait KokoroExt<R: Runtime> {
    fn kokoro(&self) -> &Kokoro<R>;
}

impl<R: Runtime, T: Manager<R>> crate::KokoroExt<R> for T {
    fn kokoro(&self) -> &Kokoro<R> {
        self.state::<Kokoro<R>>().inner()
    }
}

/// Initializes the plugin.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("kokoro")
        .invoke_handler(tauri::generate_handler![
            commands::model_status,
            commands::start_download,
            commands::cancel_download,
            commands::delete_model,
            commands::synthesize,
            commands::cancel_synthesis,
        ])
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            let kokoro = mobile::init(app, api)?;
            #[cfg(not(target_os = "android"))]
            let kokoro = desktop::init(app, api)?;
            app.manage(kokoro);
            Ok(())
        })
        .build()
}
