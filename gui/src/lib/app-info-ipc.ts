import { invoke } from "@tauri-apps/api/core";

/** アプリのバージョン(例: "0.0.7"。先頭に"v"は付かない)。出所はRust側(tauri.conf.jsonのversion)。 */
export function getAppVersion(): Promise<string> {
  return invoke<string>("get_app_version");
}
