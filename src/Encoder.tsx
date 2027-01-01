import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Zap, X } from "lucide-react";
import Lab from "./Lab";
import { load, save, t } from "./i18n";
import type { Video } from "./App";

type Job = {
  id: number; video: Video; codec: string; crf: number; preset: string; container: string; height: number | null;
  status: "queued" | "running" | "done" | "failed"; percent: number; fps: number; speed: number; note: string;
  started?: number; output?: string; vmaf?: number; lab?: boolean; scene?: number;
};
const mb = (b: number) => (b / 2 ** 20).toFixed(1) + " MB";
const stored = load<Job[]>("jobs", []).map(j => j.status === "running" || j.status === "queued"
  ? { ...j, status: "failed" as const, note: "Interrupted" } : j);
let nextId = Math.max(0, ...stored.map(j => j.id)) + 1;
const firstId = nextId;

export default function Encoder({ video, page, go }: { video?: Video; page: string; go: (p: string) => void }) {
  const [codec, setCodec] = useState("h264");
  const [crf, setCrf] = useState(21);
  const [preset, setPreset] = useState("medium");
  const [container, setContainer] = useState("mkv");
  const [height, setHeight] = useState(0);
  const [jobs, setJobs] = useState<Job[]>(stored);
  const [presets, setPresets] = useState(load<{ name: string; codec: string; crf: number; preset: string; container: string; height: number }[]>("presets", []));
  const [name, setName] = useState("");
  useEffect(() => save("presets", presets), [presets]);
  // Progress updates are frequent, so only status and results are written.
  const snapshot = JSON.stringify(jobs.slice(-50).map(j => ({ ...j, percent: j.status === "done" ? 100 : 0, fps: 0, speed: 0, lab: false })));
  useEffect(() => save("jobs", JSON.parse(snapshot)), [snapshot]);
  const [target, setTarget] = useState(95);
  const [task, setTask] = useState("");
  const [result, setResult] = useState("");
  const idle = !task && !jobs.some(j => j.status === "running" || j.status === "queued");
  useEffect(() => { setResult(""); }, [video?.path, codec, preset, target]);

  async function search() {
    if (!video) return;
    setTask(t("Testing samples with ab-av1. This can take a long time.")); setResult("");
    try {
      const line = await invoke<string>("find_crf", { input: video.path, codec, preset, vmaf: target });
      const found = line.match(/crf (\d+)/);
      if (found) setCrf(+found[1]);
      setResult(line);
    } catch (e) { setResult(String(e)); }
    setTask("");
  }
  async function score(j: Job) {
    setTask(`${t("Measuring VMAF for")} ${j.video.name}`);
    try {
      const vmaf = await invoke<number>("measure_vmaf", { source: j.video.path, output: j.output,
        width: j.video.width, height: j.video.height });
      update(j.id, { vmaf });
    } catch (e) { setResult(String(e)); }
    setTask("");
  }
  const [scene, setScene] = useState(false);
  const [, tick] = useState(0);
  const sceneRunning = jobs.some(j => j.status === "running" && j.scene);
  useEffect(() => {
    if (!sceneRunning) return;
    const timer = setInterval(() => tick(n => n + 1), 1000);
    return () => clearInterval(timer);
  }, [sceneRunning]);
  const update = (id: number, change: Partial<Job>) => setJobs(l => l.map(j => j.id === id ? { ...j, ...change } : j));

  useEffect(() => {
    const un = listen<{ id: number; percent: number; fps: number; speed: number }>("progress",
      ({ payload }) => update(payload.id, payload));
    return () => { un.then(f => f()); };
  }, []);

  // One encode at a time.
  useEffect(() => {
    if (task || jobs.some(j => j.status === "running")) return;
    const j = jobs.find(x => x.status === "queued");
    if (!j) return;
    update(j.id, { status: "running", started: Date.now() });
    (j.scene ? invoke<{ output: string; size: number }>("av1an_encode", { id: j.id, input: j.video.path, vmaf: j.scene })
      : invoke<{ output: string; size: number }>("encode", { job: {
      id: j.id, input: j.video.path, codec: j.codec, crf: j.crf, preset: j.preset, container: j.container,
      height: j.height, duration: j.video.duration, subtitles: j.video.subtitles } }))
      .then(r => {
        const change = (1 - r.size / j.video.size) * 100;
        update(j.id, { status: "done", percent: 100, output: r.output,
          note: `${mb(j.video.size)} ${t("to")} ${mb(r.size)}, ${Math.abs(change).toFixed(0)}% ${t(change >= 0 ? "smaller" : "LARGER")}. ${t("Saved:")} ${r.output}` });
      })
      .catch(e => update(j.id, { status: "failed", note: String(e) }));
  }, [jobs, task]);

  const shown = (j: Job) =>
    page === "Queue" ? j.status === "queued" || j.status === "running" || j.id >= firstId
    : page === "Quality Lab" ? j.status === "done"
    : page === "History" && (j.status === "done" || j.status === "failed");
  const add = () => video && (go("Queue"), setJobs(l => [...l, {
    id: nextId++, video, codec: scene ? "h264" : codec, crf, preset, container: scene ? "mkv" : container,
    height: !scene && height && height < video.height ? height : null, scene: scene ? target : undefined,
    status: "queued", percent: 0, fps: 0, speed: 0, note: "" }]));

  return <>
    {page === "Convert" && !video && <p>{t("Add a video on the Dashboard first.")}</p>}
    {page === "Convert" && video && <div className="card form">
      <b className="wide" dir="auto">{video.name}</b>
      <div className="wide row">
        <select value="" onChange={e => { const p = presets.find(x => x.name === e.target.value); if (!p) return;
          setCodec(p.codec); setCrf(p.crf); setPreset(p.preset); setContainer(p.container); setHeight(p.height); setName(p.name); }}>
          <option value="">{t("Choose a preset")}</option>{presets.map(p => <option key={p.name}>{p.name}</option>)}</select>
        <input type="text" dir="auto" placeholder={t("Preset name")} value={name} onChange={e => setName(e.target.value)} />
        <button className="pill" disabled={!name.trim()} onClick={() => setPresets(l => [...l.filter(p => p.name !== name.trim()), { name: name.trim(), codec, crf, preset, container, height }])}>{t("Save preset")}</button>
        <button className="pill" disabled={!presets.some(p => p.name === name)} onClick={() => setPresets(l => l.filter(p => p.name !== name))}>{t("Delete preset")}</button>
      </div>
      <label>{t("Codec")}<select value={codec} onChange={e => { setCodec(e.target.value); setCrf(e.target.value === "h264" ? 21 : 23); }}>
        <option value="h264">{t("H.264 (faster)")}</option><option value="h265">{t("H.265 (smaller, slower)")}</option></select></label>
      <label>{t("Speed preset")}<select value={preset} onChange={e => setPreset(e.target.value)}>
        {["veryfast", "faster", "fast", "medium", "slow", "slower"].map(p => <option key={p}>{p}</option>)}</select></label>
      <label>{t("Resolution")}<select value={height} onChange={e => setHeight(+e.target.value)}>
        <option value={0}>{t("Original")}</option>
        {[1080, 720, 576, 480].filter(h => h < video.height).map(h => <option key={h} value={h}>{h}p</option>)}</select></label>
      <label>{t("Format")}<select value={container} onChange={e => setContainer(e.target.value)}>
        <option value="mkv">{t("MKV (keeps subtitles)")}</option><option value="mp4">{t("MP4 (no subtitles)")}</option></select></label>
      <label className="wide">CRF {crf} ({t("lower means better quality and a bigger file")})
        <input type="range" min={10} max={40} value={crf} onChange={e => setCrf(+e.target.value)} /></label>
      <label>{t("Quality target")}<select value={target} onChange={e => setTarget(+e.target.value)}>
        {[90, 93, 95, 97].map(t => <option key={t} value={t}>VMAF {t}</option>)}</select></label>
      <button className="pill" disabled={!idle} onClick={search}>{t("Find CRF for me")}</button>
      {result && <span className="wide" dir="auto">{result}</span>}
      <label className="wide row"><input type="checkbox" checked={scene} onChange={e => setScene(e.target.checked)} />
        {t("Scene by scene with Av1an (experimental)")}</label>
      {scene && <span className="wide">{t("Uses H.264, MKV, original resolution and the quality target. CRF and speed preset are ignored.")}</span>}
      <button className="start wide" onClick={add}><Zap size={18} /> {t("Start compressing")}</button>
    </div>}
    {page === "Presets" && (presets.length === 0 ? <p>{t("Nothing here yet")}</p> : presets.map(p =>
      <div className="card row" key={p.name}>
        <b dir="auto">{p.name}</b><span>{p.codec === "h264" ? "H.264" : "H.265"}, CRF {p.crf}, {p.preset}, {p.container.toUpperCase()}</span>
        <button className="pill" onClick={() => { setCodec(p.codec); setCrf(p.crf); setPreset(p.preset); setContainer(p.container); setHeight(p.height); setScene(false); setName(p.name); go("Convert"); }}>{t("Use")}</button>
        <button className="pill" onClick={() => setPresets(l => l.filter(x => x.name !== p.name))}>{t("Delete preset")}</button>
      </div>))}
    {page === "Quality Lab" && result && <p className="error" dir="auto">{result}</p>}
    {(page === "Queue" || page === "Quality Lab") && !jobs.some(shown) && <p>{t("Nothing here yet")}</p>}
    {task && <div className="card job"><div><span dir="auto">{task}</span><progress /></div>
      <button onClick={() => invoke("cancel")}>{t("Cancel")}</button></div>}
    {page === "History" && (jobs.some(j => j.status === "done" || j.status === "failed")
      ? <button className="pill" onClick={() => setJobs(l => l.filter(j => j.status === "queued" || j.status === "running"))}>{t("Clear finished")}</button>
      : <p>{t("Nothing here yet")}</p>)}
    {jobs.filter(shown).map(j => <div className="card job" key={j.id}>
      <div><b dir="auto">{j.video.name}</b>
        <span>{j.scene ? `Av1an, H.264, VMAF ${j.scene}` : `${j.codec === "h264" ? "H.264" : "H.265"}, CRF ${j.crf}, ${j.preset}`}</span>
        {j.scene && j.status === "running" ? <progress /> : <progress value={j.percent} max={100} />}
        <span dir="auto">{j.status === "running"
          ? j.scene ? `${Math.floor((Date.now() - j.started!) / 1000)}s ${t("elapsed")}`
          : `${j.percent.toFixed(1)}%, ${j.fps} fps, ${Math.floor(j.video.duration * j.percent / 100)}s ${t("of video done")}, ${Math.floor((Date.now() - j.started!) / 1000)}s ${t("elapsed")}` + (j.speed > 0 ? `, ${Math.ceil(j.video.duration * (1 - j.percent / 100) / j.speed / 60)} ${t("min left")}` : "")
          : j.status === "queued" ? t("Queued") : t(j.note)}</span>
        {j.status === "done" && <div className="actions">
          {j.vmaf !== undefined ? <b>VMAF {j.vmaf.toFixed(1)} ({t("every 5th frame")})</b>
            : <button className="pill" disabled={!idle} onClick={() => score(j)}>{t("Measure VMAF")}</button>}
          <button className="pill" onClick={() => update(j.id, { lab: !j.lab })}>{t(j.lab ? "Close comparison" : "Compare")}</button>
        </div>}
        {j.lab && <Lab source={j.video.path} output={j.output!} duration={j.video.duration} />}
      </div>
      <button aria-label={j.status === "running" ? "Cancel" : "Remove"}
        onClick={() => j.status === "running" ? invoke("cancel") : setJobs(l => l.filter(x => x.id !== j.id))}><X size={16} /></button>
    </div>)}
  </>;
}
