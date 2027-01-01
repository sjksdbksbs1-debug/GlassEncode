export const load = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k)!) ?? d; } catch { return d; } };
export const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full */ } };

let lang = load("lang", "en");
export const getLang = () => lang;
export const setLang = (l: string) => { lang = l; save("lang", l); };

const fa: Record<string, string> = {
  "Dashboard": "داشبورد", "Convert": "تبدیل", "Queue": "صف", "Quality Lab": "آزمایشگاه کیفیت", "Presets": "پریست‌ها", "History": "تاریخچه", "Settings": "تنظیمات",
  "Drag and drop your videos here": "ویدیوها را اینجا بکشید و رها کنید", "or click to browse files": "یا برای انتخاب فایل کلیک کنید", "Add video": "افزودن ویدیو", "Reading…": "در حال خواندن…",
  "Resolution": "رزولوشن", "Codec": "کدک", "Size": "حجم", "Duration": "مدت", "Frame rate": "نرخ فریم", "Bitrate": "بیت‌ریت", "Audio tracks": "ترک‌های صدا", "Subtitles": "زیرنویس", "None": "ندارد", "Unknown": "نامشخص",
  "H.264 (faster)": "H.264 (سریع‌تر)", "H.265 (smaller, slower)": "H.265 (کم‌حجم‌تر، کندتر)", "Speed preset": "پریست سرعت", "Original": "اصلی", "Format": "فرمت", "MKV (keeps subtitles)": "MKV (زیرنویس می‌ماند)", "MP4 (no subtitles)": "MP4 (بدون زیرنویس)",
  "lower means better quality and a bigger file": "عدد کمتر یعنی کیفیت بهتر و حجم بیشتر", "Quality target": "هدف کیفیت", "Find CRF for me": "پیدا کردن CRF", "Start compressing": "شروع فشرده‌سازی",
  "Save preset": "ذخیرهٔ پریست", "Delete preset": "حذف پریست", "Preset name": "نام پریست", "Choose a preset": "انتخاب پریست",
  "Testing samples with ab-av1. This can take a long time.": "ab-av1 در حال آزمایش نمونه‌هاست. ممکن است طول بکشد.", "Measuring VMAF for": "سنجش VMAF برای", "Cancel": "لغو", "Cancelled": "لغو شد", "Interrupted": "ناتمام ماند", "Queued": "در صف",
  "of video done": "از ویدیو انجام شد", "elapsed": "سپری شده", "min left": "دقیقه مانده", "to": "به", "smaller": "کوچک‌تر", "LARGER": "بزرگ‌تر", "Saved:": "ذخیره شد:",
  "every 5th frame": "هر فریم پنجم", "Measure VMAF": "سنجش VMAF", "Compare": "مقایسه", "Close comparison": "بستن مقایسه", "Clear finished": "پاک کردن تمام‌شده‌ها", "Nothing here yet": "هنوز چیزی نیست",
  "Left is the original, right is compressed": "چپ: اصلی، راست: فشرده", "Frame at": "فریم در", "Scene by scene with Av1an (experimental)": "صحنه به صحنه با Av1an (آزمایشی)", "Uses H.264, MKV, original resolution and the quality target. CRF and speed preset are ignored.": "از H.264، فرمت MKV، رزولوشن اصلی و هدف کیفیت استفاده می‌کند. CRF و پریست سرعت نادیده گرفته می‌شوند.", "Check installed tools": "بررسی ابزارهای نصب‌شده", "Compression settings": "تنظیمات فشرده‌سازی", "Add a video on the Dashboard first.": "اول در داشبورد یک ویدیو اضافه کنید.", "Use": "استفاده", "Theme": "تم", "Language": "زبان", "Reduce transparency and effects": "کاهش شفافیت و افکت‌ها",
};
export const t = (s: string) => (lang === "fa" ? fa[s] ?? s : s);
