use crate::encode::Active;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{io::Read, process::{Command, Stdio}};
use tauri::{AppHandle, Manager};

// Runs a long tool that `cancel` can stop. Returns (stdout, stderr).
pub(crate) fn capture(app: &AppHandle, mut cmd: Command) -> Result<(String, String), String> {
    let state = app.state::<Active>();
    *state.cancelled.lock().unwrap() = false;
    let mut child = cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped())
        .spawn().map_err(|e| format!("Could not start the tool. Is it installed and in PATH? ({e})"))?;
    let mut out = child.stdout.take().unwrap();
    let mut err = child.stderr.take().unwrap();
    *state.child.lock().unwrap() = Some(child);
    let reader = std::thread::spawn(move || { let mut b = Vec::new(); let _ = err.read_to_end(&mut b); b });
    let mut o = Vec::new();
    let _ = out.read_to_end(&mut o);
    let e = reader.join().unwrap_or_default();
    let child = state.child.lock().unwrap().take();
    let ok = child.map(|mut c| c.wait().map(|s| s.success()).unwrap_or(false)).unwrap_or(false);
    let (o, e) = (String::from_utf8_lossy(&o).into_owned(), String::from_utf8_lossy(&e).into_owned());
    if *state.cancelled.lock().unwrap() { return Err("Cancelled".into()); }
    if !ok {
        let tail: Vec<&str> = e.lines().rev().take(5).collect();
        return Err(tail.into_iter().rev().collect::<Vec<_>>().join("\n"));
    }
    Ok((o, e))
}

#[tauri::command]
pub async fn find_crf(app: AppHandle, input: String, codec: String, preset: String, vmaf: u8) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let encoder = if codec == "h265" { "libx265" } else { "libx264" };
        let mut cmd = crate::tool("ab-av1");
        cmd.args(["crf-search", "-i", &input, "-e", encoder, "--preset", &preset,
                  "--min-vmaf", &vmaf.to_string(), "--crf-increment", "1"]);
        let (out, _) = capture(&app, cmd)?;
        out.lines().rev().find(|l| l.contains("crf ")).map(str::to_string)
            .ok_or_else(|| "ab-av1 returned no result".to_string())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn measure_vmaf(app: AppHandle, source: String, output: String, width: u64, height: u64) -> Result<f64, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let graph = format!("[0:V:0]setpts=PTS-STARTPTS,scale={width}:{height}:flags=bicubic[d];\
                             [1:V:0]setpts=PTS-STARTPTS[r];[d][r]libvmaf=n_subsample=5");
        let mut cmd = crate::tool("ffmpeg");
        cmd.args(["-hide_banner", "-nostats", "-i", &output, "-i", &source, "-lavfi", &graph, "-f", "null", "-"]);
        let (_, err) = capture(&app, cmd)?;
        err.split("VMAF score:").nth(1).and_then(|s| s.split_whitespace().next()?.parse().ok())
            .ok_or_else(|| "No VMAF score. This FFmpeg build may lack libvmaf.".to_string())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn frame(path: String, at: f64) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let out = crate::tool("ffmpeg")
            .args(["-v", "error", "-ss", &at.to_string(), "-i", &path, "-frames:v", "1",
                   "-vf", "scale=1280:720:force_original_aspect_ratio=decrease", "-q:v", "2",
                   "-f", "image2pipe", "-c:v", "mjpeg", "-"])
            .output().map_err(|e| e.to_string())?;
        if out.stdout.is_empty() { return Err("Could not read a frame".to_string()); }
        Ok(format!("data:image/jpeg;base64,{}", STANDARD.encode(out.stdout)))
    }).await.map_err(|e| e.to_string())?
}
