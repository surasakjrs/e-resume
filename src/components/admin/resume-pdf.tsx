"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatPeriod, formatPoint, tr, trList, type Locale } from "@/lib/i18n";
import type { GalleryKind, Resume } from "@/lib/schema";
import { capturePdfSheet } from "@/lib/capture-pdf-sheet";

/**
 * One-page A4 resume built from the editor's current data (published or not),
 * exported as a PDF attachment by the authenticated renderer.
 */

const L = {
  en: {
    profile: "Profile",
    experience: "Experience",
    skills: "Skills",
    certificates: "Certifications & development",
    education: "Education",
    languages: "Languages",
    apps: "Personal projects",
    hobbies: "Interests",
    present: "Present",
    kinds: { certificate: "Credentials", training: "Training", competition: "Competitions", activity: "Activities" },
  },
  th: {
    profile: "สรุปประวัติวิชาชีพ",
    experience: "ประสบการณ์ทำงาน",
    skills: "ความเชี่ยวชาญทางเทคนิค",
    certificates: "ใบรับรองและการพัฒนาความรู้",
    education: "การศึกษา",
    languages: "ภาษา",
    apps: "โปรเจกต์ส่วนตัว",
    hobbies: "งานอดิเรก",
    present: "ปัจจุบัน",
    kinds: { certificate: "ใบรับรอง", training: "การอบรม", competition: "การแข่งขัน", activity: "กิจกรรม" },
  },
} as const;

type Part = "summary" | "experience" | "skills" | "certificates" | "education" | "languages" | "apps" | "hobbies" | "photo" | "phone" | "email";

const partLabels: Record<Part, string> = {
  summary: "Profile summary",
  experience: "Experience",
  skills: "Skills",
  certificates: "Certificates & training",
  education: "Education",
  languages: "Languages",
  apps: "Apps",
  hobbies: "Hobbies",
  photo: "Photo",
  email: "Email",
  phone: "Phone number",
};

// Preserve a readable one-page PDF while allowing a small final reduction for dense resumes.
const MIN_SCALE = 0.72;

type PageMargins = { top: number; right: number; bottom: number; left: number };
const DEFAULT_MARGINS: PageMargins = { top: 10, right: 11, bottom: 10, left: 11 };
const MARGIN_FIELDS = [
  { key: "top", en: "Top", th: "บน" },
  { key: "right", en: "Right", th: "ขวา" },
  { key: "bottom", en: "Bottom", th: "ล่าง" },
  { key: "left", en: "Left", th: "ซ้าย" },
] as const;

const prettyUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

function Heading({ children, compact = false }: { children: React.ReactNode; compact?: boolean }) {
  return (
    // Letter-spacing suits Latin capitals but pulls Thai vowels and tone marks away from their consonants.
    // Keep the divider next to, not behind, the floated profile photo.
    <h2 className={`flow-root mb-[0.35em] ${compact ? "mt-[0.55em]" : "mt-[0.8em]"} border-b border-black pb-[0.15em] font-display text-[calc(10pt*var(--s))] font-semibold uppercase tracking-[0.06em] [:lang(th)_&]:tracking-normal`}>
      {children}
    </h2>
  );
}

function Sheet({ data, lang, parts }: { data: Resume; lang: Locale; parts: Record<Part, boolean> }) {
  const t = L[lang];
  const isThai = lang === "th";
  const p = data.profile;
  const other: Locale = lang === "en" ? "th" : "en";
  const name = tr(p.name, lang);
  const altName = p.name[other] && p.name[other] !== name ? p.name[other] : "";
  const phoneDigits = p.phone.replace(/[\s().-]/g, "");
  const contact = [
    { text: tr(p.location, lang), href: "" },
    { text: parts.email ? p.email : "", href: `mailto:${p.email}` },
    { text: parts.phone ? p.phone : "", href: /^\+?\d+$/.test(phoneDigits) ? `tel:${phoneDigits}` : "" },
  ].filter((item) => item.text);
  const kinds: GalleryKind[] = ["certificate", "training", "competition", "activity"];
  const hobbies = trList(p.hobbies, lang);

  return (
    <div lang={lang} className={`text-black [overflow-wrap:anywhere] ${isThai ? "text-[calc(8.8pt*var(--s))] leading-[1.38]" : "text-[calc(9.3pt*var(--s))] leading-[1.42]"}`}>
      {/* Float the photo so Profile can begin below the contact lines, without a photo-height gap. */}
      <div className="flow-root">
        {parts.photo && p.photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.photo} alt="" className="float-right mb-[2mm] ml-[5mm] h-[30mm] w-[25mm] object-cover object-center" />
        )}
        <header>
          <h1 className={`font-display ${isThai ? "text-[calc(22pt*var(--s))]" : "text-[calc(24pt*var(--s))]"} font-bold leading-[1.08] tracking-[-0.01em]`} style={{ fontVariationSettings: '"wdth" 80' }}>
            {name}
            {altName && <span className="ml-[0.4em] text-[0.5em] font-medium tracking-normal text-neutral-500">{altName}</span>}
          </h1>
          {tr(p.headline, lang) && <p className="mt-[0.2em] text-[calc(10.5pt*var(--s))]">{tr(p.headline, lang)}</p>}
          {(contact.length > 0 || data.links.length > 0) && (
            <p className="mt-[0.35em] flex flex-wrap items-baseline gap-x-[0.55em] text-neutral-600">
              {contact.map(({ text, href }, i) => (
                <span key={i} className="min-w-0 max-w-full border-neutral-300 not-first:border-l not-first:pl-[0.55em]">
                  {href ? <a href={href}>{text}</a> : text}
                </span>
              ))}
              {data.links.map((link) => (
                <a key={link.id} href={link.url} className="min-w-0 max-w-full">{prettyUrl(link.url)}</a>
              ))}
            </p>
          )}
        </header>

      {parts.summary && tr(p.summary, lang) && (
        <section>
          <Heading compact>{t.profile}</Heading>
          {tr(p.summary, lang)
            .split(/\n{2,}/)
            .map((para, i) => (
              <p key={i} className={i ? "mt-[0.35em]" : ""}>
                {para}
              </p>
            ))}
        </section>
      )}
      </div>

      {parts.skills && data.skills.some((g) => g.items[lang].length > 0) && (
        <section>
          <Heading>{t.skills}</Heading>
          <ul>
            {data.skills.filter((g) => g.items[lang].length > 0).map((g) => (
              <li key={g.id}>
                <b className="font-semibold">{tr(g.group, lang)}:</b> {g.items[lang].join(", ")}
              </li>
            ))}
          </ul>
        </section>
      )}

      {parts.experience && data.experience.length > 0 && (
        <section>
          <Heading>{t.experience}</Heading>
          <div className="space-y-[0.5em]">
            {data.experience.map((e) => {
              const bullets = trList(e.highlights, lang);
              const meta = [tr(e.company, lang), tr(e.location, lang)].filter(Boolean).join(", ");
              return (
                <article key={e.id} className="break-inside-avoid">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-[3mm] gap-y-[0.5mm]">
                    <p className="min-w-0 flex-1">
                      <b className="font-semibold">{tr(e.role, lang)}</b>
                      {meta && <span className="text-neutral-700"> | {meta}</span>}
                    </p>
                    <span className="shrink-0 whitespace-nowrap text-neutral-600">{formatPeriod(e.start, e.end, lang)}</span>
                  </div>
                  {tr(e.description, lang) && <p className="text-neutral-700">{tr(e.description, lang)}</p>}
                  {bullets.length > 0 && (
                    <ul className="mt-[0.15em] space-y-[0.08em]">
                      {bullets.map((b, i) => (
                        <li key={i} className="relative pl-[1.1em] before:absolute before:left-[0.2em] before:top-[0.68em] before:size-[0.28em] before:rounded-full before:bg-black">
                          {b}
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {parts.apps && data.apps.length > 0 && (
        <section>
          <Heading>{t.apps}</Heading>
          <ul>
            {data.apps.map((a) => (
              <li key={a.id}>
                <b className="font-semibold">{a.name}</b>
                {a.platform && <span className="text-neutral-600"> ({a.platform})</span>}
                {tr(a.tagline, lang) && <span>: {tr(a.tagline, lang)}</span>}
                {(a.url || a.repoUrl) && (
                  <span className="text-neutral-600">
                    {" "}
                    <a href={a.url || a.repoUrl}>{prettyUrl(a.url || a.repoUrl)}</a>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {parts.certificates && data.gallery.length > 0 && (
        <section>
          <Heading>{t.certificates}</Heading>
          <ul>
            {kinds.map((k) => {
              const items = data.gallery.filter((g) => g.kind === k);
              if (!items.length) return null;
              return (
                <li key={k}>
                  <b className="font-semibold">{t.kinds[k]}:</b>{" "}
                  {items
                    .map((g) => {
                      const title = tr(g.title, lang);
                      const when = formatPoint(g.date, lang);
                      return when && !title.includes(when) ? `${title} (${when})` : title;
                    })
                    .join("; ")}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(parts.education || parts.languages || parts.hobbies) && (
        <section>
          <Heading>{[parts.education && t.education, parts.languages && t.languages].filter(Boolean).join(lang === "th" ? "และ" : " & ") || t.hobbies}</Heading>
          {parts.education && (
            <ul>
              {data.education.map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-[3mm] gap-y-[0.5mm]">
                  <span className="min-w-0 flex-1">
                    {[tr(e.degree, lang), tr(e.school, lang)].filter(Boolean).join(", ")}
                    {tr(e.note, lang) && <span className="text-neutral-600"> ({tr(e.note, lang)})</span>}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-neutral-600">{formatPeriod(e.start, e.end, lang)}</span>
                </li>
              ))}
            </ul>
          )}
          {parts.languages && data.spokenLanguages.length > 0 && (
            <p className={parts.education ? "mt-[0.3em]" : ""}>
              <b className="font-semibold">{t.languages}:</b>{" "}
              {data.spokenLanguages.map((l) => [tr(l.name, lang), tr(l.level, lang)].filter(Boolean).join(" – ")).join("; ")}
            </p>
          )}
          {parts.hobbies && hobbies.length > 0 && (
            <p className="mt-[0.3em]">
              <b className="font-semibold">{t.hobbies}:</b> {hobbies.join(", ")}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

/** Drops list items the owner switched off for the one-page resume. */
function forPdf(data: Resume): Resume {
  return {
    ...data,
    experience: data.experience.filter((i) => i.pdf),
    apps: data.apps.filter((i) => i.pdf),
    gallery: data.gallery.filter((i) => i.pdf),
    skills: data.skills.filter((i) => i.pdf),
    education: data.education.filter((i) => i.pdf),
    spokenLanguages: data.spokenLanguages.filter((i) => i.pdf),
    links: data.links.filter((i) => i.pdf),
  };
}

export function ResumePdf({
  data: all,
  lang,
  onLangChange,
  onClose,
}: {
  data: Resume;
  lang: Locale;
  onLangChange: (lang: Locale) => void;
  onClose: () => void;
}) {
  // Contact edits belong to this PDF session only, never to the public profile.
  const [contact, setContact] = useState({ email: all.profile.email, phone: all.profile.phone });
  const data = useMemo(() => forPdf({
    ...all,
    profile: { ...all.profile, email: contact.email.trim(), phone: contact.phone.trim() },
  }), [all, contact]);
  const setLang = onLangChange;
  const [parts, setParts] = useState<Record<Part, boolean>>({
    summary: true,
    experience: true,
    skills: true,
    certificates: true,
    education: true,
    languages: true,
    apps: false,
    hobbies: false,
    photo: true,
    phone: all.profile.phoneInPdf,
    email: all.profile.emailInPdf,
  });
  const [fit, setFit] = useState({ scale: 1, overflow: false });
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [margins, setMargins] = useState<PageMargins>(DEFAULT_MARGINS);
  const [fontPercent, setFontPercent] = useState(100);
  const [autoFit, setAutoFit] = useState(true);
  const [preview, setPreview] = useState(1);
  const sheet = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  // Fit both dimensions: Thai text and long URLs can overflow horizontally as well as vertically.
  // Never silently label a clipped A4 resume as fitting on one page.
  const refit = useCallback(() => {
    const el = sheet.current;
    if (!el) return;
    const overflows = () =>
      el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
    const requested = fontPercent / 100;
    let s = requested;
    el.style.setProperty("--s", String(s));
    // The chosen font size is respected unless one-page auto-fit is enabled.
    const floor = Math.min(MIN_SCALE, requested);
    while (autoFit && overflows() && s > floor) {
      s = Math.max(floor, Math.round((s - 0.02) * 100) / 100);
      el.style.setProperty("--s", String(s));
    }
    setFit({ scale: s, overflow: overflows() });
  }, [fontPercent, autoFit]);

  useLayoutEffect(() => {
    refit();
    document.fonts?.ready.then(refit);
    // Photos load async and can change the header height.
    const imgs = Array.from(sheet.current?.querySelectorAll("img") ?? []);
    imgs.forEach((img) => img.complete || img.addEventListener("load", refit, { once: true }));
  }, [lang, parts, data, margins, refit]);

  // Scale the on-screen preview to the available width; printing ignores this.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPreview(Math.min(1, (el.clientWidth - 32) / 794)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    document.documentElement.classList.add("printing-resume");
    return () => {
      removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("printing-resume");
    };
  }, [onClose]);

  const download = async () => {
    if (exporting || fit.overflow || !sheet.current) return;
    setExporting(true);
    setExportError("");
    try {
      await document.fonts.ready;
      const el = sheet.current;
      if (!el) return;
      await Promise.all(Array.from(el.querySelectorAll("img")).map((img) => img.decode()));
      refit();
      if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) {
        throw new Error("Content exceeds one A4 page. Adjust the layout before exporting.");
      }
      const body = await capturePdfSheet(el, lang);
      const response = await fetch("/api/resume-pdf", { method: "POST", headers: { "Content-Type": "application/json" }, body });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || "Could not generate the PDF.");
      }
      if (!response.headers.get("content-type")?.startsWith("application/pdf")) throw new Error("The server did not return a PDF.");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      const base = (tr(data.profile.name, "en") || "Resume").replace(/[\\/:*?"<>|\s]+/g, "_");
      link.href = url;
      link.download = base + "_Resume_" + lang.toUpperCase() + ".pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Could not generate the PDF.");
    } finally { setExporting(false); }
  };

  const available: Record<Part, boolean> = {
    summary: Boolean(tr(data.profile.summary, lang)),
    experience: data.experience.length > 0,
    skills: data.skills.some((g) => g.items[lang].length > 0),
    certificates: data.gallery.length > 0,
    education: data.education.length > 0,
    languages: data.spokenLanguages.length > 0,
    apps: data.apps.length > 0,
    hobbies: trList(data.profile.hobbies, lang).length > 0,
    photo: Boolean(data.profile.photo),
    phone: Boolean(data.profile.phone),
    email: Boolean(data.profile.email),
  };
  const shown = Object.fromEntries((Object.keys(parts) as Part[]).map((k) => [k, parts[k] && available[k]])) as Record<Part, boolean>;

  // Rendered only after a click in the editor, so document is always available here.
  return createPortal(
    <div id="resume-print-root" className="fixed inset-0 z-50 flex flex-col bg-wash text-ink print:static print:block print:bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-rule bg-paper px-4 py-3 print:hidden md:px-6">
        <h2 className="font-display text-lg font-bold tracking-tight">One-page resume</h2>
        <div role="group" aria-label="Language" className="flex rounded-md border border-rule p-0.5">
          {(["en", "th"] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLang(l)} disabled={exporting}
              aria-pressed={lang === l}
              className={`rounded px-3 py-1 text-sm ${lang === l ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}
            >
              {l === "en" ? "English" : "ไทย"}
            </button>
          ))}
        </div>
        <span className={`text-sm ${fit.overflow ? "font-medium" : "text-muted"}`} aria-live="polite">
          {fit.overflow
            ? "Content exceeds A4. Turn off a section or shorten some highlights before exporting."
            : fit.scale !== 1
              ? `Fits on one page (text at ${Math.round(fit.scale * 100)}%)`
              : "Fits on one page"}
        </span>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-rule px-4 py-2 text-sm transition-colors hover:border-ink">
            Close
          </button>
          <button type="button" onClick={download} disabled={fit.overflow || exporting} title={fit.overflow ? "Content exceeds one A4 page" : undefined} className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper disabled:cursor-not-allowed disabled:opacity-40">
            {exporting ? (lang === "th" ? "กำลังสร้าง PDF…" : "Generating PDF…") : (lang === "th" ? "ดาวน์โหลด PDF" : "Download PDF")}
          </button>
        </div>
      </div>

      {exportError && <p role="alert" className="border-b border-rule bg-paper px-4 py-2 text-sm text-red-700">{exportError}</p>}
      <div className="border-b border-rule bg-paper px-4 py-2 print:hidden md:px-6">
        <details className="group">
          <summary className="cursor-pointer select-none py-1 text-sm font-semibold">
            {lang === "th" ? "ตั้งค่าหน้ากระดาษ A4 / ขอบและขนาดตัวอักษร" : "A4 page layout / Margins & font size"}
            <span className="ml-2 text-xs font-normal text-muted">{lang === "th" ? "กดเพื่อปรับ" : "Click to adjust"}</span>
          </summary>
          <div className="grid gap-5 pb-3 pt-3 lg:grid-cols-2">
            <div className="space-y-3">
              <label className="block text-sm">
                <span className="mb-2 flex items-center justify-between gap-3">
                  <span>{lang === "th" ? "ขนาดตัวอักษร" : "Text size"}</span>
                  <output className="tabular-nums font-medium">{fontPercent}%</output>
                </span>
                <input type="range" disabled={exporting} min="70" max="120" step="2" value={fontPercent}
                  onChange={(e) => setFontPercent(Number(e.target.value))}
                  className="w-full accent-black" />
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" disabled={exporting} checked={autoFit} onChange={(e) => setAutoFit(e.target.checked)} className="size-4 accent-black" />
                <span>{lang === "th" ? "ย่อให้พอดี A4 หนึ่งหน้าอัตโนมัติ" : "Auto-fit to one A4 page"}</span>
              </label>
              <p className="text-xs text-muted">
                {lang === "th"
                  ? `ขนาดที่ใช้จริง ${Math.round(fit.scale * 100)}% เมื่อเปิด Auto-fit ระบบอาจลดฟอนต์เพื่อไม่ให้ล้นหน้า`
                  : `Actual text scale: ${Math.round(fit.scale * 100)}%. Auto-fit may reduce the size to avoid overflow.`}
              </p>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">{lang === "th" ? "ระยะขอบกระดาษ (มม.)" : "Page margins (mm)"}</p>
              <div className="grid grid-cols-2 gap-x-5 gap-y-3">
                {MARGIN_FIELDS.map(({ key, en, th }) => (
                  <label key={key} className="block text-sm">
                    <span className="mb-1 flex items-center justify-between gap-2">
                      <span>{lang === "th" ? th : en}</span>
                      <output className="tabular-nums">{margins[key]} mm</output>
                    </span>
                    <input type="range" disabled={exporting} min="4" max="25" step="1" value={margins[key]}
                      onChange={(e) => setMargins((current) => ({ ...current, [key]: Number(e.target.value) }))}
                      className="w-full accent-black" />
                  </label>
                ))}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-rule py-2">
            <p className="text-xs text-muted">
              {lang === "th" ? "ค่าที่ปรับจะมีผลทั้ง Preview และไฟล์ PDF" : "Changes apply to the preview and the exported PDF."}
            </p>
            <button type="button"
              disabled={exporting} onClick={() => { setMargins(DEFAULT_MARGINS); setFontPercent(100); setAutoFit(true); }}
              className="shrink-0 rounded-md border border-rule px-3 py-1.5 text-xs font-medium hover:border-ink">
              {lang === "th" ? "คืนค่าเริ่มต้น" : "Reset defaults"}
            </button>
          </div>
        </details>
      </div>

      <div className="flex min-h-0 flex-1 print:block">
        <fieldset className="hidden w-56 shrink-0 overflow-y-auto border-r border-rule bg-paper p-4 print:hidden md:block">
          <legend className="sr-only">Sections to include</legend>
          <p className="mb-2 text-sm font-medium">Include</p>
          {(Object.keys(partLabels) as Part[]).map((k) => {
            const label = lang === "th" && k === "email" ? "อีเมล"
              : lang === "th" && k === "phone" ? "เบอร์โทรศัพท์" : partLabels[k];
            return (
              <div key={k}>
                <label className={`flex items-center gap-2 py-1.5 text-sm ${available[k] ? "cursor-pointer" : "text-muted/60"}`}>
                  <input type="checkbox" disabled={exporting || !available[k]} checked={shown[k]} onChange={(e) => setParts({ ...parts, [k]: e.target.checked })} className="size-4 accent-current" />
                  {label}
                </label>
                {(k === "email" || k === "phone") && (
                  <input
                    type={k === "email" ? "email" : "tel"}
                    aria-label={label}
                    placeholder={label}
                    autoComplete="off"
                    disabled={exporting}
                    value={contact[k]}
                    onChange={(e) => setContact({ ...contact, [k]: e.target.value })}
                    className="mb-1 w-full rounded-md border border-rule bg-paper px-2 py-1.5 text-sm"
                  />
                )}
              </div>
            );
          })}
          <p className="mt-2 text-xs leading-relaxed text-muted">
            {lang === "th"
              ? "ข้อมูลติดต่อที่แก้ไขที่นี่ใช้เฉพาะ PDF และจะถูกล้างเมื่อปิดหน้าต่างนี้"
              : "Contact edits apply to this PDF only and reset when you close this window."}
          </p>
          <p className="mt-4 text-xs leading-relaxed text-muted">
            Uses what&apos;s in the editor now, including unpublished changes. Download creates a PDF file directly.
          </p>
        </fieldset>

        <div ref={stage} className="min-w-0 flex-1 overflow-auto p-4 print:overflow-visible print:p-0">
          <div className="mx-auto print:m-0" style={{ width: 794 * preview, height: 1123 * preview }}>
            <div className="origin-top-left print:!transform-none" style={{ transform: `scale(${preview})` }}>
              <div ref={sheet} className="resume-sheet box-border h-[297mm] w-[210mm] overflow-hidden bg-white shadow-[0_10px_40px_-10px_rgba(0,0,0,0.3)] print:shadow-none"
                style={{
                  paddingTop: `${margins.top}mm`,
                  paddingRight: `${margins.right}mm`,
                  paddingBottom: `${margins.bottom}mm`,
                  paddingLeft: `${margins.left}mm`,
                }}>
                <Sheet data={data} lang={lang} parts={shown} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
