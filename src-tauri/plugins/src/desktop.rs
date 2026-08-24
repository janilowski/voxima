use serde::de::DeserializeOwned;
use tauri::{plugin::PluginApi, AppHandle, Runtime};

use crate::models::*;

pub fn init<R: Runtime, C: DeserializeOwned>(
    app: &AppHandle<R>,
    _api: PluginApi<R, C>,
) -> crate::Result<Kokoro<R>> {
    Ok(Kokoro(app.clone()))
}

pub struct Kokoro<R: Runtime>(AppHandle<R>);

impl<R: Runtime> Kokoro<R> {
    fn unsupported(&self) -> crate::Error {
        crate::Error::UnsupportedPlatform
    }

    pub fn model_status(&self) -> crate::Result<ModelStatus> {
        Err(self.unsupported())
    }
    pub fn start_download(&self) -> crate::Result<ModelStatus> {
        Err(self.unsupported())
    }
    pub fn cancel_download(&self) -> crate::Result<ModelStatus> {
        Err(self.unsupported())
    }
    pub fn delete_model(&self) -> crate::Result<ModelStatus> {
        Err(self.unsupported())
    }
    pub fn synthesize(&self, _payload: SynthesisRequest) -> crate::Result<SynthesisResponse> {
        Err(self.unsupported())
    }
    pub fn cancel_synthesis(&self, _payload: CancelSynthesisRequest) -> crate::Result<()> {
        Err(self.unsupported())
    }
}
