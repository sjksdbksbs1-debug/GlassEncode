use serde::{Deserialize, Serialize};
use std::{io::{BufRead, BufReader, Read}, path::{Path, PathBuf}, process::{Child, Stdio}, sync::Mutex};
use tauri::{AppHandle, Emitter, State};

#[derive(Default)]
pub struct Active { pub child: Mutex<Option<Child>>, pub cancelled: Mutex<bool> }

impl Active {
    pub fn kill(&self) {
        if let Some(c) = self.child.lock().unwrap().as_mut() {
            // ab-av1 starts its own ffmpeg, so stop the whole process tree.
            #[cfg(windows)]
            let _ = crate::tool("taskkill").args(["/PID", &c.id().to_string(), "/T", "/F"]).output();
            let _ = c.kill();
        }
    }
}

#[derive(Deserialize)]
pub struct Job {
    id: u32, input: String, codec: String, crf: u8, preset: String,
    container: String, height: Option<u32>, duration: f64, subtitles: Vec<String>,
}

#[derive(Serialize, Clone)]
struct Progress { id: u32, percent: f64, fps: f64, speed: f64 }

#[derive(Serialize)]
pub struct Done { pub output: String, pub size: u64 }

pub(crate) fn free_name(input: &str, ext: &str) -> PathBuf {
    let p = Path::new(input);
    let stem = p.file_stem().unwrap_or_default().to_string_lossy();
    (1..).map(|n| p.with_file_name(if n == 1 { format!("{stem}_glass.{ext}") } else { format!("{stem}_glass{n}.{ext}") }))
        .find(|c| !c.exists()).unwrap()
}

fn run(app: AppHandle, state: &Active, job: Job) -> Result<Done, String> {
    let encoder = match job.codec.as_str() { "h264" => "libx264", "h265" => "libx265", _ => return Err("Unsupported codec".into()) };
    let mkv = job.container == "mkv";
    let output = free_name(&job.input, if mkv { "mkv" } else { "mp4" });
    let mut cmd = crate::tool("ffmpeg");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000 | 0x4000); // hidden, below-normal priority
    }
    cmd.args(["-nostdin", "-n", "-v", "error", "-nostats", "-progress", "pipe:1", "-i", &job.input])
        .args(["-map", "0:V:0", "-map", "0:a?", "-map_metadata", "0", "-map_chapters", "0"])
        .args(["-c:v", encoder, "-crf", &job.crf.to_string(), "-preset", &job.preset, "-c:a", "copy"]);
    if let Some(h) = job.height { cmd.args(["-vf", &format!("scale=-2:{h}")]); }
    if mkv {
        let codec = if job.subtitles.iter().any(|s| s.starts_with("mov_text")) { "srt" } else { "copy" };
        cmd.args(["-map", "0:s?", "-c:s", codec]);
    } else if job.codec == "h265" {
        cmd.args(["-tag:v", "hvc1"]);
    }
    cmd.arg(&output).stdout(Stdio::piped()).stderr(Stdio::piped());

    *state.cancelled.lock().unwrap() = false;
    let mut child = cmd.spawn().map_err(|e| format!("Could not run ffmpeg: {e}"))?;
    let stdout = child.stdout.take().unwrap();
    let mut stderr = child.stderr.take().unwrap();
    *state.child.lock().unwrap() = Some(child);
    let errors = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stderr.read_to_end(&mut buf);
        String::from_utf8_lossy(&buf).into_owned()
    });

    let mut p = Progress { id: job.id, percent: 0.0, fps: 0.0, speed: 0.0 };
    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        let Some((key, value)) = line.split_once('=') else { continue };
        match key {
            "fps" => p.fps = value.parse().unwrap_or(0.0),
            "speed" => p.speed = value.trim().trim_end_matches('x').parse().unwrap_or(0.0),
            "out_time_us" if job.duration > 0.0 => {
                p.percent = (value.parse::<f64>().unwrap_or(0.0) / 1e6 / job.duration * 100.0).clamp(0.0, 99.9)
            }
            "progress" => { let _ = app.emit("progress", p.clone()); }
            _ => {}
        }
    }
    let child = state.child.lock().unwrap().take();
    let ok = child.map(|mut c| c.wait().map(|s| s.success()).unwrap_or(false)).unwrap_or(false);
    let log = errors.join().unwrap_or_default();
    if !ok {
        let _ = std::fs::remove_file(&output); // never leave a broken file
        if *state.cancelled.lock().unwrap() { return Err("Cancelled".into()); }
        return Err(if log.trim().is_empty() { "ffmpeg failed".into() } else { log.trim().into() });
    }
    let size = std::fs::metadata(&output).map_err(|e| e.to_string())?.len();
    Ok(Done { output: output.to_string_lossy().into_owned(), size })
}

#[tauri::command]
pub async fn encode(app: AppHandle, job: Job) -> Result<Done, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state: State<Active> = tauri::Manager::state(&app);
        run(app.clone(), &state, job)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn cancel(state: State<Active>) {
    *state.cancelled.lock().unwrap() = true;
    state.kill();
}
