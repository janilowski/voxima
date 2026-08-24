use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelStatus {
    pub phase: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub current_file: Option<String>,
    pub error: Option<String>,
    pub available_bytes: u64,
    pub revision: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SynthesisRequest {
    pub request_id: String,
    pub text: String,
    pub voice_id: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CancelSynthesisRequest {
    pub request_id: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SynthesisResponse {
    pub audio_base64: String,
    pub media_type: String,
    pub duration_seconds: f64,
    pub metrics: SynthesisMetrics,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SynthesisMetrics {
    pub phoneme_count: u32,
    pub frame_count: u32,
    pub phonemize_ms: u64,
    pub predictor_ms: u64,
    pub prosody_ms: u64,
    pub source_ms: u64,
    pub vocoder_ms: u64,
    pub inverse_stft_ms: u64,
    pub total_ms: u64,
}
