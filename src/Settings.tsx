import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getLang, load, save, setLang, t } from "./i18n";

export default function Settings({ hidden, onLanguage }: { hidden: boolean; onLanguage: () => void }) {
  const [theme, setTheme] = useState(load("theme", "dark"));
  const [lite, setLite] = useState(load("lite", false));
  const [tools, setTools] = useState<{ name: string; version: string | null }[]>([]);
  const [checking, setChecking] = useState(false);
  async function check() {
    setChecking(true);
    try { setTools(await invoke("dependencies")); } finally { setChecking(false); }
  }
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: light)");
    const apply = () => { document.documentElement.dataset.theme = theme === "system" ? (media.matches ? "light" : "dark") : theme; };
    apply(); save("theme", theme);
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  useEffect(() => { document.documentElement.toggleAttribute("data-lite", lite); save("lite", lite); }, [lite]);
  useEffect(() => { document.documentElement.dir = getLang() === "fa" ? "rtl" : "ltr"; });

  return <div className="card form" hidden={hidden}>
    <label>{t("Theme")}<select value={theme} onChange={e => setTheme(e.target.value)}>
      {[["dark", "Dark Glass"], ["liquid", "Liquid Glass"], ["neon", "Neon Night"], ["light", "Light Glass"], ["classic", "Classic Dark"], ["system", "System"]]
        .map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
    <label>{t("Language")}<select value={getLang()} onChange={e => { setLang(e.target.value); onLanguage(); }}>
      <option value="en">English</option><option value="fa">فارسی</option></select></label>
    <label className="wide row"><input type="checkbox" checked={lite} onChange={e => setLite(e.target.checked)} /> {t("Reduce transparency and effects")}</label>
    <button className="pill wide" disabled={checking} onClick={check}>{t("Check installed tools")}</button>
    {tools.map(d => <div className="wide" dir="ltr" key={d.name}>{d.version ? "✅" : "❌"} <b>{d.name}</b> <span>{d.version ?? "not found"}</span></div>)}
  </div>;
}
