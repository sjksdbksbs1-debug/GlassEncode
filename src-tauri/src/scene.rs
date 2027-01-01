use crate::encode::{free_name, Done};
use serde::Serialize;
use tauri::AppHandle;

// Experimental: Av1an splits by scene and picks a quality level for each one.
#[tauri::command]
pub async fn av1an_encode(app: AppHandle, id: u32, input: String, vmaf: u8) -> Result<Done, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let output = free_name(&input, "mkv");
        let temp = std::env::temp_dir().join(format!("glassencode-av1an-{id}"));
        let mut cmd = crate::tool("av1an");
        cmd.arg("-i").arg(&input).arg("-o").arg(&output).arg("--temp").arg(&temp)
            .args(["-e", "x264", "-w", "1", "--concat", "ffmpeg", "--quiet",
                   "--target-quality", &vmaf.to_string()]);
        let result = crate::lab::capture(&app, cmd);
        let _ = std::fs::remove_dir_all(&temp);
        if let Err(e) = result {
            let _ = std::fs::remove_file(&output);
            return Err(e);
        }
        let size = std::fs::metadata(&output).map_err(|e| e.to_string())?.len();
        Ok(Done { output: output.to_string_lossy().into_owned(), size })
    }).await.map_err(|e| e.to_string())?
}

#[derive(Serialize)]
pub struct Dependency { name: &'static str, version: Option<String> }

fn first_line(name: &str, arg: &str) -> Option<String> {
    let out = crate::tool(name).arg(arg).output().ok().filter(|o| o.status.success())?;
    String::from_utf8_lossy(&out.stdout).lines().next().map(str::to_string)
}

#[tauri::command]
pub async fn dependencies() -> Result<Vec<Dependency>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut list: Vec<Dependency> = [("ffmpeg", "-version"), ("ffprobe", "-version"), ("ab-av1", "--version"),
            ("av1an", "--version"), ("x264", "--version"), ("vspipe", "--version"), ("mkvmerge", "--version")]
            .into_iter().map(|(name, arg)| Dependency { name, version: first_line(name, arg) }).collect();
        let has = |query: &str, word: &str| crate::tool("ffmpeg").args(["-hide_banner", query]).output()
            .is_ok_and(|o| String::from_utf8_lossy(&o.stdout).contains(word));
        for (name, query, word) in [("libvmaf", "-filters", "libvmaf"), ("libx264", "-encoders", "libx264"),
                                    ("libx265", "-encoders", "libx265")] {
            list.push(Dependency { name, version: has(query, word).then(|| "FFmpeg".to_string()) });
        }
        list
    }).await.map_err(|e| e.to_string())
}
