// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/

use std::path::{Path, PathBuf};
use std::process::Command;

/// Example Tauri command — callable from the frontend via `invoke('greet', { name })`
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello from Etern, {}! 🎮", name)
}

/// Try to find a Windows executable in well-known install locations when the
/// caller passed a bare filename like "retroarch.exe".
#[cfg(target_os = "windows")]
fn resolve_windows_executable(exe_name: &str) -> Option<String> {
    let env = std::env::var;
    let program_files     = env("ProgramFiles").unwrap_or_else(|_| String::from(r"C:\Program Files"));
    let program_files_x86 = env("ProgramFiles(x86)").unwrap_or_else(|_| String::from(r"C:\Program Files (x86)"));
    let appdata           = env("APPDATA").unwrap_or_default();
    let local_appdata     = env("LOCALAPPDATA").unwrap_or_default();
    let user_profile      = env("USERPROFILE").unwrap_or_default();

    let base = Path::new(exe_name).file_stem().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();

    let mut candidates: Vec<String> = Vec::new();
    if base == "retroarch" {
        candidates.extend([
            String::from(r"C:\RetroArch-Win64\retroarch.exe"),
            String::from(r"C:\RetroArch\retroarch.exe"),
            format!(r"{}\RetroArch\retroarch.exe", appdata),
            format!(r"{}\RetroArch\retroarch.exe", local_appdata),
            format!(r"{}\RetroArch\retroarch.exe", program_files),
            format!(r"{}\RetroArch\retroarch.exe", program_files_x86),
            format!(r"{}\RetroArch\retroarch.exe", user_profile),
        ]);
    }
    candidates.extend([
        format!(r"{}\{}", program_files, exe_name),
        format!(r"{}\{}", program_files_x86, exe_name),
        format!(r"{}\Programs\{}", local_appdata, exe_name),
    ]);

    candidates.into_iter().find(|p| Path::new(p).exists())
}

/// Spawn an external emulator process and detach.
///
/// Frontend calls: `invoke('launch_emulator', { executable, args })`.
/// Returns Ok(pid) on success, Err(message) on failure.
#[tauri::command]
async fn launch_emulator(executable: String, args: Vec<String>) -> Result<u32, String> {
    if executable.trim().is_empty() {
        return Err("Executable path is empty".to_string());
    }

    // Resolve bare executable names on Windows via well-known install dirs.
    #[allow(unused_mut)]
    let mut resolved = executable.clone();
    #[cfg(target_os = "windows")]
    {
        if !resolved.contains('\\') && !resolved.contains('/') {
            if let Some(found) = resolve_windows_executable(&resolved) {
                resolved = found;
            }
        }
    }

    // macOS: if the executable is a .app bundle, launch via `open -a`.
    #[cfg(target_os = "macos")]
    {
        let lower = resolved.to_lowercase();
        if lower.ends_with(".app") {
            let app_name = PathBuf::from(&resolved)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or(&resolved)
                .to_string();
            let mut cmd = Command::new("open");
            cmd.arg("-a").arg(&app_name);
            if !args.is_empty() {
                cmd.arg("--args");
                cmd.args(&args);
            }
            return cmd
                .spawn()
                .map(|c| c.id())
                .map_err(|e| format!("Failed to spawn `open -a {}`: {}", app_name, e));
        }
    }

    let mut cmd = Command::new(&resolved);
    cmd.args(&args);

    // Use the executable's own folder as the working directory so it can find
    // sibling DLLs / assets (important on Windows).
    let abs = Path::new(&resolved);
    if abs.is_absolute() || resolved.contains('/') || resolved.contains('\\') {
        if let Some(parent) = abs.parent() {
            if parent.exists() {
                cmd.current_dir(parent);
            }
        }
    }

    cmd.spawn()
        .map(|c| c.id())
        .map_err(|e| format!("Failed to spawn `{}`: {}", resolved, e))
}

/// Check whether a given absolute path exists on disk.
/// Used by the frontend to validate user-saved emulator paths.
#[tauri::command]
fn path_exists(path: String) -> bool {
    Path::new(&path).exists()
}

/// Application entry point.
/// The `#[cfg_attr(mobile, tauri::mobile_entry_point)]` attribute makes this
/// function the entry point when building for mobile platforms via Tauri Mobile.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![greet, launch_emulator, path_exists])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
