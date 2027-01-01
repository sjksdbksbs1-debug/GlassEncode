import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { t } from "./i18n";

export default function Lab({ source, output, duration }: { source: string; output: string; duration: number }) {
  const [at, setAt] = useState(Math.floor(duration / 3));
  const [split, setSplit] = useState(50);
  const [images, setImages] = useState<string[]>([]);
  const [error, setError] = useState("");

  async function load() {
    setError("");
    try {
      const a = await invoke<string>("frame", { path: source, at });
      const b = await invoke<string>("frame", { path: output, at });
      setImages([a, b]);
    } catch (e) { setError(String(e)); }
  }
  useEffect(() => { load(); }, []);

  return <div className="lab">
    {images.length > 0 && <>
      <div className="compare" dir="ltr">
        <img src={images[1]} alt="Compressed" />
        <img src={images[0]} alt="Original" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
        <i style={{ left: `${split}%` }} />
      </div>
      <label dir="ltr">{t("Left is the original, right is compressed")}
        <input type="range" min={0} max={100} value={split} onChange={e => setSplit(+e.target.value)} /></label>
    </>}
    <label>{t("Frame at")} {Math.floor(at / 60)}:{String(at % 60).padStart(2, "0")}
      <input type="range" min={0} max={Math.max(0, Math.floor(duration) - 1)} value={at}
        onChange={e => setAt(+e.target.value)} onPointerUp={load} onKeyUp={load} /></label>
    {error && <p className="error">{error}</p>}
  </div>;
}
