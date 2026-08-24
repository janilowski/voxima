use tauri::{command, AppHandle, Runtime};

use crate::models::*;
use crate::{KokoroExt, Result};

#[command]
pub(crate) async fn model_status<R: Runtime>(app: AppHandle<R>) -> Result<ModelStatus> {
    app.kokoro().model_status()
}

#[command]
pub(crate) async fn start_download<R: Runtime>(app: AppHandle<R>) -> Result<ModelStatus> {
    app.kokoro().start_download()
}

#[command]
pub(crate) async fn cancel_download<R: Runtime>(app: AppHandle<R>) -> Result<ModelStatus> {
    app.kokoro().cancel_download()
}

#[command]
pub(crate) async fn delete_model<R: Runtime>(app: AppHandle<R>) -> Result<ModelStatus> {
    app.kokoro().delete_model()
}

#[command]
pub(crate) async fn synthesize<R: Runtime>(
    app: AppHandle<R>,
    payload: SynthesisRequest,
) -> Result<SynthesisResponse> {
    app.kokoro().synthesize(payload)
}

#[command]
pub(crate) async fn cancel_synthesis<R: Runtime>(
    app: AppHandle<R>,
    payload: CancelSynthesisRequest,
) -> Result<()> {
    app.kokoro().cancel_synthesis(payload)
}
