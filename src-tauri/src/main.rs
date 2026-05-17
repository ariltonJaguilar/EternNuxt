// Prevents an additional console window from appearing on Windows in release builds.
// Remove this if you plan to use a terminal for debugging.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    etern_lib::run()
}
