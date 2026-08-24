use serde::de::DeserializeOwned;
use tauri::{
    plugin::{PluginApi, PluginHandle},
    AppHandle, Runtime,
};

use crate::models::*;

pub fn init<R: Runtime, C: DeserializeOwned>(
    _app: &AppHandle<R>,
    api: PluginApi<R, C>,
) -> crate::Result<Kokoro<R>> {
    #[cfg(target_os = "android")]
    let handle = api.register_android_plugin("app.voxima.kokoro", "KokoroPlugin")?;
    Ok(Kokoro(handle))
}

pub struct Kokoro<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> Kokoro<R> {
    pub fn model_status(&self) -> crate::Result<ModelStatus> {
        self.0
            .run_mobile_plugin("modelStatus", ())
            .map_err(Into::into)
    }

    pub fn start_download(&self) -> crate::Result<ModelStatus> {
        self.0
            .run_mobile_plugin("startDownload", ())
            .map_err(Into::into)
    }

    pub fn cancel_download(&self) -> crate::Result<ModelStatus> {
        self.0
            .run_mobile_plugin("cancelDownload", ())
            .map_err(Into::into)
    }

    pub fn delete_model(&self) -> crate::Result<ModelStatus> {
        self.0
            .run_mobile_plugin("deleteModel", ())
            .map_err(Into::into)
    }

    pub fn synthesize(&self, payload: SynthesisRequest) -> crate::Result<SynthesisResponse> {
        self.0
            .run_mobile_plugin("synthesize", payload)
            .map_err(Into::into)
    }

    pub fn cancel_synthesis(&self, payload: CancelSynthesisRequest) -> crate::Result<()> {
        self.0
            .run_mobile_plugin("cancelSynthesis", payload)
            .map_err(Into::into)
    }
}
