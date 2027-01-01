#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod encode;
mod lab;
mod scene;

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use serde_json::Value;
use std::{path::Path, process::Command};

#[derive(Serialize)]
struct Video {
    path: String, name: String, size: u64, duration: f64, width: u64, height: u64,
    fps: f64, codec: String, bitrate: u64, audio: Vec<String>, subtitles: Vec<String>,
    thumbnail: Option<String>,
}

fn tool(name: &str) -> Command {
    let mut c = Command::new(name);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // no console window
    }
    c
}

#[tauri::command]
async fn check_tools() -> Result<(), String> {
    for name in ["ffmpeg", "ffprobe"] {
        tool(name).arg("-version").output()
            .map_err(|_| format!("{name} was not found. Install FFmpeg and add its bin folder to PATH."))?;
    }
    Ok(())
}

fn thumbnail(path: &str, at: &str) -> Option<String> {
    let out = tool("ffmpeg")
        .args(["-v", "error", "-ss", at, "-i", path, "-frames:v", "1", "-vf", "scale=192:-2",
               "-f", "image2pipe", "-c:v", "mjpeg", "-"])
        .output().ok()?;
    (!out.stdout.is_empty()).then(|| format!("data:image/jpeg;base64,{}", STANDARD.encode(out.stdout)))
}

fn probe(path: String) -> Result<Video, String> {
    let out = tool("ffprobe")
        .args(["-v", "error", "-print_format", "json", "-show_format", "-show_streams", &path])
        .output().map_err(|e| format!("Could not run ffprobe: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    let json: Value = serde_json::from_slice(&out.stdout).map_err(|e| e.to_string())?;
    let streams = json["streams"].as_array().ok_or("No streams found")?;
    let text = |v: &Value| v.as_str().unwrap_or("").to_string();
    let num = |v: &Value| v.as_str().and_then(|s| s.parse::<f64>().ok()).unwrap_or(0.0);
    let video = streams.iter()
        .find(|s| s["codec_type"] == "video" && s["disposition"]["attached_pic"] != 1)
        .ok_or("This file has no video stream")?;
    let tracks = |kind: &str| -> Vec<String> {
        streams.iter().filter(|s| s["codec_type"] == kind).map(|s| {
            let lang = s["tags"]["language"].as_str().unwrap_or("und");
            format!("{} ({lang})", text(&s["codec_name"]))
        }).collect()
    };
    let fps = text(&video["avg_frame_rate"]).split_once('/')
        .and_then(|(a, b)| Some(a.parse::<f64>().ok()? / b.parse::<f64>().ok()?))
        .filter(|f| f.is_finite()).unwrap_or(0.0);
    Ok(Video {
        name: Path::new(&path).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
        size: num(&json["format"]["size"]) as u64,
        duration: num(&json["format"]["duration"]),
        bitrate: num(&json["format"]["bit_rate"]) as u64,
        width: video["width"].as_u64().unwrap_or(0),
        height: video["height"].as_u64().unwrap_or(0),
        codec: text(&video["codec_name"]),
        fps,
        audio: tracks("audio"),
        subtitles: tracks("subtitle"),
        thumbnail: thumbnail(&path, "1").or_else(|| thumbnail(&path, "0")),
        path,
    })
}

#[tauri::command]
async fn probe_video(path: String) -> Result<Video, String> {
    tauri::async_runtime::spawn_blocking(move || probe(path)).await.map_err(|e| e.to_string())?
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(encode::Active::default())
        .on_window_event(|w, e| {
            if let tauri::WindowEvent::Destroyed = e {
                tauri::Manager::state::<encode::Active>(w).kill();
            }
        })
        .invoke_handler(tauri::generate_handler![check_tools, probe_video, encode::encode, encode::cancel, lab::find_crf, lab::measure_vmaf, lab::frame, scene::av1an_encode, scene::dependencies])
        .run(tauri::generate_context!())
        .expect("failed to start GlassEncode");
}
