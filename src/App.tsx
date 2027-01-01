import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import Encoder from "./Encoder";
import SettingsPage from "./Settings";
import { t } from "./i18n";
import { Home, Play, List, FlaskConical, Star, Clock, Settings, Clapperboard, FolderOpen, X, Minus, Square } from "lucide-react";

export type Video = {
  path: string; name: string; size: number; duration: number; width: number; height: number;
  fps: number; codec: string; bitrate: number; audio: string[]; subtitles: string[]; thumbnail: string | null;
};
const NAV = [["Dashboard", Home], ["Convert", Play], ["Queue", List], ["Quality Lab", FlaskConical],
  ["Presets", Star], ["History", Clock], ["Settings", Settings]] as const;
const size = (b: number) => b >= 1e9 ? (b / 2 ** 30).toFixed(2) + " GB" : (b / 2 ** 20).toFixed(1) + " MB";
const time = (s: number) => new Date(s * 1000).toISOString().slice(11, 19);

export default function App() {
  const [videos, setVideos] = useState<Video[]>([]);
  const [selected, setSelected] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const queue = useRef(Promise.resolve());
  const [page, setPage] = useState("Dashboard");
  const [, refresh] = useState(0);
  const win = getCurrentWindow();

  // One probe at a time keeps memory low on old machines.
  function add(paths: string[]) {
    queue.current = queue.current.then(async () => {
      setBusy(true); setErrors([]);
      for (const path of paths) {
        try {
          const v = await invoke<Video>("probe_video", { path });
          setVideos(list => [...list.filter(x => x.path !== path), v]);
          setSelected(path);
        } catch (e) { setErrors(list => [...list, `${path}: ${e}`]); }
      }
      setBusy(false);
    });
  }
  async function browse() {
    const picked = await open({ multiple: true, filters: [
      { name: "Video", extensions: ["mp4", "mkv", "mov", "avi", "webm", "m4v", "ts", "flv", "wmv"] },
      { name: "All files", extensions: ["*"] }] });
    if (picked) add(picked);
  }
  useEffect(() => {
    invoke("check_tools").catch(e => setErrors([String(e)]));
    const un = getCurrentWebview().onDragDropEvent(({ payload }) => {
      setOver(payload.type === "enter" || payload.type === "over");
      if (payload.type === "drop") add(payload.paths);
    });
    return () => { un.then(f => f()); };
  }, []);

  const v = videos.find(x => x.path === selected) ?? videos[0];
  return (
    <div className="app">
      <aside data-tauri-drag-region>
        <h1><Play fill="currentColor" /> GlassEncode</h1>
        {NAV.map(([label, Icon]) =>
          <button key={label} className={page === label ? "nav on" : "nav"} onClick={() => setPage(label)}>
            <Icon size={18} /> {t(label)}
          </button>)}
        <small>v0.1.0</small>
      </aside>
      <main>
        <header data-tauri-drag-region>
          <button aria-label="Minimize" onClick={() => win.minimize()}><Minus size={16} /></button>
          <button aria-label="Maximize" onClick={() => win.toggleMaximize()}><Square size={13} /></button>
          <button aria-label="Close" onClick={() => win.close()}><X size={16} /></button>
        </header>
        <div hidden={page !== "Dashboard"} style={{ display: "contents" }}>
        <section className={over ? "drop over" : "drop"} onClick={browse}>
          <Clapperboard size={48} />
          <strong>{t("Drag and drop your videos here")}</strong>
          <span>{t("or click to browse files")}</span>
          <button className="pill"><FolderOpen size={16} /> {t(busy ? "Reading…" : "Add video")}</button>
        </section>
        {errors.map(e => <p className="error" key={e} dir="auto">{e}</p>)}
        {videos.map(x =>
          <div key={x.path} className={x === v ? "card file on" : "card file"} onClick={() => setSelected(x.path)}>
            {x.thumbnail ? <img src={x.thumbnail} alt="" /> : <Clapperboard />}
            <div><b dir="auto">{x.name}</b><span>{time(x.duration)}, {x.width}×{x.height}, {x.codec}, {size(x.size)}</span></div>
            <button aria-label="Remove" onClick={e => { e.stopPropagation(); setVideos(l => l.filter(y => y !== x)); }}><X size={16} /></button>
          </div>)}
        {v && <>
          <div className="stats">
            {[["Resolution", `${v.width}×${v.height}`], ["Codec", v.codec], ["Size", size(v.size)], ["Duration", time(v.duration)],
              ["Frame rate", v.fps ? v.fps.toFixed(2) + " fps" : t("Unknown")], ["Bitrate", v.bitrate ? (v.bitrate / 1e6).toFixed(2) + " Mbps" : t("Unknown")],
              ["Audio tracks", v.audio.join(", ") || t("None")], ["Subtitles", v.subtitles.join(", ") || t("None")]]
              .map(([k, val]) => <div className="card" key={k}><b>{val}</b><span>{t(k)}</span></div>)}
          </div>
        </>}
          {v && <button className="start" onClick={() => setPage("Convert")}>{t("Compression settings")}</button>}
        </div>
        <Encoder video={v} page={page} go={setPage} />
        <SettingsPage hidden={page !== "Settings"} onLanguage={() => refresh(n => n + 1)} />
      </main>
    </div>
  );
}
