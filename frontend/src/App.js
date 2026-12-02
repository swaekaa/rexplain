import { useState, useRef, useEffect, useCallback } from "react";
import axios from "axios";
import ReactMarkdown from "react-markdown";
import { LineChart, Line, BarChart, Bar, YAxis, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import InteractiveDiagram from "./InteractiveDiagram";
import { HALFTONE_SAMPLES } from "./halftoneSamples";
import { CodeTypeAnimation } from "./components/ui/code-type-animation";
import { AnimatedListItem } from "./components/magicui/AnimatedList";
import AnimatedCircularProgressBar from "./components/magicui/AnimatedCircularProgressBar";
import ProgressiveBlur from "./components/magicui/ProgressiveBlur";
import UserMenu from "./UserMenu";
import WorkspaceSidebar from "./WorkspaceSidebar";
import { useAuth } from "./AuthContext";
import { useWorkspace } from "./useWorkspace";
import "./index.css";

// ─── Environment & API Config ───────────────────────────────────────────────
const API_URL =
  (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API_URL)
    ? import.meta.env.VITE_API_URL
    : (process.env.REACT_APP_API_URL || "http://127.0.0.1:8000");
console.log("[RExplain] API_URL resolved to:", API_URL);

// ─── Axios Interceptor for Render Cold Starts ────────────────────────────────
axios.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error;
    if (!config || !config.retry) {
      config.retry = 0;
    }

    // Render free tier sleeping returns 502 Bad Gateway or timeouts
    const isRenderColdStart = !response || response.status === 502 || response.status === 503 || error.code === 'ECONNABORTED';

    if (isRenderColdStart && config.retry < 3) {
      config.retry += 1;
      console.log(`[RExplain] Backend may be sleeping. Retrying request (${config.retry}/3) in 5s...`);
      window.dispatchEvent(new CustomEvent("backend-waking-up"));
      await new Promise(resolve => setTimeout(resolve, 5000));
      return axios(config);
    }
    return Promise.reject(error);
  }
);

// ─── HTTP Method badge colors ───────────────────────────────────────────────
function methodBg(method) {
  const styles = {
    GET: "text-green-400 bg-green-400/10 border-green-400/20",
    POST: "text-blue-400 bg-blue-400/10 border-blue-400/20",
    PUT: "text-orange-400 bg-orange-400/10 border-orange-400/20",
    PATCH: "text-purple-400 bg-purple-400/10 border-purple-400/20",
    DELETE: "text-red-400 bg-red-400/10 border-red-400/20",
    HEAD: "text-secondary bg-white/5 border-white/10",
    OPTIONS: "text-secondary bg-white/5 border-white/10",
  };
  return styles[method] || "text-secondary bg-white/5 border-white/10";
}

// ─── File Preview Modal ─────────────────────────────────────────────────────
function FilePreviewModal({ repoUrl, filePath, onClose }) {
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function fetchFile() {
      try {
        console.log("API URL:", API_URL);
        const res = await axios.post(`${API_URL}/files/content`, { repo_url: repoUrl, file_path: filePath });
        console.log("Response:", res.data);
        setContent(res.data.content);
        setLoading(false);
      } catch (err) {
        console.error("API Error:", err);
        if (err.response) {
          console.error("Backend response:", err.response.data);
        }
        setError(err.response?.data?.detail || "Backend not reachable. Try again.");
        setLoading(false);
      }
    }
    fetchFile();
  }, [repoUrl, filePath]);

  return (
    <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-10" onClick={onClose}>
      <div className="bg-surface-container-lowest w-full max-w-4xl max-h-full rounded-2xl overflow-hidden flex flex-col shadow-[0_20px_40px_rgba(0,0,0,0.1)] border border-outline" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center px-6 py-4 border-b border-outline bg-primary/[0.02]">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-secondary !text-lg">description</span>
            <span className="text-primary font-body font-semibold text-sm">{filePath}</span>
          </div>
          <button onClick={onClose} className="bg-transparent border-none text-secondary hover:text-primary transition-colors cursor-pointer flex items-center">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 bg-transparent">
          {loading ? (
            <div className="text-secondary font-body text-sm">Loading preview...</div>
          ) : error ? (
            <div className="text-red-400 font-body text-sm">⚠️ {error}</div>
          ) : (
            <pre className="m-0 font-mono text-xs text-secondary/80 whitespace-pre-wrap break-all leading-relaxed">
              {content}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Commit Graph ────────────────────────────────────────────────────────────
function CommitGraph({ commits }) {
  if (!commits || commits.length === 0) return null;

  // Use only the latest 30 commits (most recent activity)
  const recent = [...commits].slice(0, 30);

  // Group by date for granularity
  const dataMap = {};
  recent.forEach(c => {
    if (!c.date) return;
    const d = new Date(c.date);
    if (isNaN(d)) return;
    const key = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const ts = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    dataMap[ts] = { date: key, count: (dataMap[ts]?.count || 0) + 1 };
  });

  // Sort chronologically
  const data = Object.keys(dataMap)
    .sort((a, b) => Number(a) - Number(b))
    .map(k => dataMap[k]);

  if (data.length === 0) return null;

  const tooltipBg = '#141419';
  const tooltipBorder = 'rgba(255,255,255,0.10)';
  const tooltipText = '#f4f4f5';
  const axisColor = '#52525b';

  return (
    <div className="h-[220px] w-full mt-2">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
          <XAxis dataKey="date" stroke={axisColor} fontSize={9} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis stroke={axisColor} fontSize={9} tickLine={false} axisLine={false} allowDecimals={false} />
          <Tooltip
            contentStyle={{ background: tooltipBg, border: `1px solid ${tooltipBorder}`, borderRadius: 10, color: tooltipText, fontSize: 12, boxShadow: '0 4px 20px rgba(0,0,0,0.35)' }}
            itemStyle={{ color: "#e4e4e7" }}
            formatter={(val) => [val, 'Commits']}
          />
          <Line type="monotone" dataKey="count" stroke="#e4e4e7" strokeWidth={2} dot={{ r: 3, fill: "#e4e4e7" }} activeDot={{ r: 5, fill: "#ffffff" }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─── File Types Graph ────────────────────────────────────────────────────────
function FileTypesGraph({ langs }) {
  if (!langs || langs.length === 0) return null;

  const data = langs.map(([ext, count]) => ({ ext, count }));

  const tooltipBg = '#141419';
  const tooltipBorder = 'rgba(255,255,255,0.10)';
  const tooltipText = '#f4f4f5';
  const axisColor = '#52525b';
  const cursorFill = 'rgba(255,255,255,0.04)';

  return (
    <div className="h-[200px] w-full mt-2">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
          <XAxis dataKey="ext" stroke={axisColor} fontSize={10} tickLine={false} axisLine={false} />
          <YAxis stroke={axisColor} fontSize={10} tickLine={false} axisLine={false} />
          <Tooltip
            contentStyle={{ background: tooltipBg, border: `1px solid ${tooltipBorder}`, borderRadius: 8, color: tooltipText, fontSize: 12 }}
            itemStyle={{ color: "#e4e4e7" }}
            cursor={{ fill: cursorFill }}
          />
          <Bar dataKey="count" fill="#e4e4e7" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─── Halftone Sample Preview Switcher (temporary until final choice) ────────
function HalftoneSamplePicker({ activeIndex, setActiveIndex }) {
  const [expanded, setExpanded] = useState(false);
  const current = HALFTONE_SAMPLES[activeIndex] || HALFTONE_SAMPLES[0];

  const prev = () => setActiveIndex((i) => (i - 1 + HALFTONE_SAMPLES.length) % HALFTONE_SAMPLES.length);
  const next = () => setActiveIndex((i) => (i + 1) % HALFTONE_SAMPLES.length);

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2 max-w-[calc(100vw-2rem)]">
      {expanded && (
        <div className="w-[340px] sm:w-[440px] max-h-[62vh] overflow-y-auto scroll-hide rounded-2xl border border-white/15 bg-zinc-950/95 backdrop-blur-xl p-3 shadow-[0_24px_64px_rgba(0,0,0,0.8)]">
          <div className="flex items-center justify-between px-1 pb-2.5 mb-2.5 border-b border-white/10">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400">Halftone Backgrounds</p>
              <p className="text-xs text-zinc-200 font-medium">Select a sample to preview on the landing page</p>
            </div>
            <button
              onClick={() => setExpanded(false)}
              className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Close sample picker"
            >
              <span className="material-symbols-outlined !text-base">close</span>
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {HALFTONE_SAMPLES.map((sample, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={sample.id}
                  onClick={() => setActiveIndex(idx)}
                  className={`group relative rounded-xl overflow-hidden border text-left transition-all ${
                    selected
                      ? "border-white ring-2 ring-white/40 scale-[1.02]"
                      : "border-white/10 hover:border-white/40 opacity-80 hover:opacity-100"
                  }`}
                >
                  <div className="aspect-video w-full bg-zinc-900 overflow-hidden">
                    <img
                      src={sample.src}
                      alt={sample.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="px-2 py-1.5 bg-zinc-950/90">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-bold text-white">#{sample.id}</span>
                      <span
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ backgroundColor: sample.accent }}
                      />
                    </div>
                    <p className="text-[10px] text-zinc-400 truncate">{sample.title}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-zinc-950/85 backdrop-blur-xl p-1.5 pl-3 shadow-[0_12px_40px_rgba(0,0,0,0.65)]">
        <button
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2.5 text-left pr-2 hover:opacity-90 transition-opacity"
          title="Open all 20 halftone samples"
        >
          <img
            src={current.src}
            alt={current.title}
            className="w-8 h-5 rounded object-cover border border-white/20"
          />
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[10px] font-bold text-white">#{current.id}</span>
              <span className="text-[11px] font-medium text-zinc-200 max-w-[130px] truncate">{current.title}</span>
            </div>
            <span className="block text-[9px] text-zinc-400">{current.palette} · 20 samples</span>
          </div>
        </button>

        <div className="flex items-center gap-1 border-l border-white/10 pl-1.5">
          <button
            onClick={prev}
            className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Previous background"
          >
            <span className="material-symbols-outlined !text-base">chevron_left</span>
          </button>
          <button
            onClick={next}
            className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Next background"
          >
            <span className="material-symbols-outlined !text-base">chevron_right</span>
          </button>
          <button
            onClick={() => setExpanded((v) => !v)}
            className="px-2.5 h-7 rounded-full bg-white text-zinc-950 font-mono text-[10px] font-bold uppercase tracking-wider hover:bg-zinc-200 transition-colors"
          >
            {expanded ? "Hide" : "All 20"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Landing Page ──────────────────────────────────────────────────────────
function LandingPage({ repoUrl, setRepoUrl, onAnalyze, loading, error, workspaceProps }) {
  const [sampleIndex, setSampleIndex] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const q = parseInt(params.get("sample"), 10);
      if (!isNaN(q) && q >= 1 && q <= HALFTONE_SAMPLES.length) return q - 1;
    } catch (_) {}
    return 6; // Default preview: #07 Athena Helmeted Profile
  });

  const activeSample = HALFTONE_SAMPLES[sampleIndex] || HALFTONE_SAMPLES[0];
  const isLightInk = activeSample.ink === "dark";
  const layout = activeSample.layout || "left";
  const handleKey = (e) => { if (e.key === "Enter") onAnalyze(); };

  const quickRepos = ["facebook/react", "tiangolo/fastapi", "vercel/next.js"];

  // Map each layout mode to editorial hero positioning that avoids covering the artwork's subject
  const sectionAlignClass = {
    "left": "items-center justify-start pt-24 pb-16",
    "right": "items-center justify-end pt-24 pb-16",
    "top-center": "items-start justify-center pt-24 md:pt-28 pb-44",
    "top-right": "items-start justify-end pt-24 md:pt-28 pb-44",
    "bottom-left": "items-end justify-start pt-36 pb-20",
  }[layout] || "items-center justify-start pt-24 pb-16";

  const contentBoxClass = {
    "left": "w-full max-w-[640px] text-left items-start",
    "right": "w-full max-w-[640px] text-left md:text-right items-start md:items-end ml-auto",
    "top-center": "w-full max-w-[740px] text-center items-center mx-auto",
    "top-right": "w-full max-w-[620px] text-left md:text-right items-start md:items-end ml-auto",
    "bottom-left": "w-full max-w-[620px] text-left items-start",
  }[layout] || "w-full max-w-[640px] text-left items-start";

  const chipJustifyClass = {
    "right": "justify-start md:justify-end",
    "top-right": "justify-start md:justify-end",
    "top-center": "justify-center",
  }[layout] || "justify-start";

  return (
    <div className="min-h-[100dvh] bg-[#09090b] text-zinc-100 font-body antialiased selection:bg-white selection:text-zinc-950 relative overflow-x-hidden">
      {/* Minimal Floating Header — adapts ink to dark vs light upper canvas */}
      <header
        className={`fixed top-0 left-0 w-full z-40 flex justify-between items-center px-5 md:px-10 py-3.5 backdrop-blur-md border-b transition-colors duration-300 ${
          isLightInk
            ? "border-black/10 bg-white/45 text-zinc-950"
            : "border-white/10 bg-zinc-950/40 text-white"
        }`}
      >
        <div className="flex items-center gap-6 md:gap-10">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="RExplain" className="h-7 md:h-8 object-contain" />
            <span className={`font-headline font-bold tracking-tight text-sm md:text-base ${isLightInk ? "text-zinc-950" : "text-white"}`}>
              RExplain
            </span>
          </div>
          <nav className={`hidden md:flex items-center gap-7 font-mono text-[11px] uppercase tracking-[0.18em] ${isLightInk ? "text-zinc-700" : "text-zinc-300"}`}>
            <a href="#capabilities" className={isLightInk ? "hover:text-black transition-colors" : "hover:text-white transition-colors"}>Capabilities</a>
            <a href="#workflows" className={isLightInk ? "hover:text-black transition-colors" : "hover:text-white transition-colors"}>Workflows</a>
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <UserMenu />
        </div>
      </header>

      {/* Hero Section with Full-Bleed Subject-Aware Halftone Canvas */}
      <section className={`relative min-h-[94dvh] flex px-5 md:px-12 lg:px-16 overflow-hidden ${sectionAlignClass}`}>
        {/* Background Halftone Image */}
        <div aria-hidden="true" className="absolute inset-0 z-0">
          <img
            key={activeSample.id}
            src={activeSample.src}
            alt=""
            style={{ objectPosition: activeSample.objectPos || "center center" }}
            className="w-full h-full object-cover transition-all duration-500"
          />
          {/* Subject-aware directional scrim preserving focal artwork */}
          <div
            className="absolute inset-0 transition-all duration-500"
            style={{ background: activeSample.scrim }}
          />
          {/* Subtle bottom transition into capabilities section */}
          <div
            className="absolute inset-x-0 bottom-0 h-28"
            style={{
              background: "linear-gradient(to bottom, transparent 0%, #09090b 100%)",
            }}
          />
        </div>

        {/* Hero Foreground Container (aligned to each image's negative space) */}
        <div className="w-full max-w-7xl mx-auto relative z-10 flex">
          <div className={`flex flex-col ${contentBoxClass}`}>
            <div
              className={`inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full border backdrop-blur-md mb-5 animate-reveal-up ${
                isLightInk
                  ? "border-black/15 bg-white/65 text-zinc-900"
                  : "border-white/20 bg-zinc-950/55 text-zinc-100"
              }`}
            >
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: activeSample.accent }}
              />
              <span className="font-mono text-[10px] uppercase tracking-[0.22em]">
                Architectural Codebase Intelligence
              </span>
            </div>

            <CodeTypeAnimation
              as="h1"
              text="RExplain"
              className={`mb-4 leading-[0.92] tracking-tighter cursor-default font-semibold ${
                isLightInk
                  ? "text-zinc-950 drop-shadow-[0_2px_16px_rgba(255,255,255,0.45)]"
                  : "text-white drop-shadow-[0_10px_32px_rgba(0,0,0,0.65)]"
              }`}
              style={{
                fontSize: "clamp(3.75rem, 9.5vw, 7.25rem)",
              }}
            />

            <p
              className={`font-headline font-bold max-w-xl mb-8 leading-[1.14] tracking-tight animate-reveal-up ${
                isLightInk
                  ? "text-zinc-900 drop-shadow-[0_1px_12px_rgba(255,255,255,0.5)]"
                  : "text-zinc-100 drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)]"
              }`}
              style={{ fontSize: "clamp(1.35rem, 2.8vw, 2.25rem)", animationDelay: "0.14s" }}
            >
              Unfold any GitHub repository with{" "}
              <span
                className={`font-serif-editorial italic font-normal text-[1.15em] underline underline-offset-8 ${
                  isLightInk ? "text-zinc-950 decoration-black/25" : "text-white decoration-white/30"
                }`}
              >
                clarity
              </span>{" "}
              and{" "}
              <span
                className="font-serif-editorial italic font-normal text-[1.15em]"
                style={{ color: activeSample.accent }}
              >
                intent.
              </span>
            </p>

            {/* Search Bar */}
            <div
              className="w-full max-w-xl relative animate-reveal-up"
              style={{ animationDelay: "0.24s" }}
            >
              <div
                className={`relative flex flex-col sm:flex-row items-center rounded-2xl p-2 sm:pl-5 gap-2 sm:gap-0 backdrop-blur-xl transition-all duration-300 ${
                  isLightInk
                    ? "bg-white/90 border border-black/15 shadow-[0_20px_50px_rgba(15,23,42,0.16)] focus-within:border-black/35"
                    : "bg-zinc-950/80 border border-white/25 shadow-[0_20px_50px_rgba(0,0,0,0.65)] focus-within:border-white/45"
                }`}
              >
                <div className="flex w-full items-center pl-2 sm:pl-0">
                  <span
                    className={`font-mono text-xs md:text-sm whitespace-nowrap hidden sm:inline ${
                      isLightInk ? "text-zinc-500" : "text-zinc-400"
                    }`}
                  >
                    github.com/
                  </span>
                  <input
                    className={`w-full bg-transparent border-none focus:outline-none focus:ring-0 font-mono text-sm md:text-base py-3 pl-1 ${
                      isLightInk
                        ? "text-zinc-950 placeholder:text-zinc-400"
                        : "text-white placeholder:text-zinc-500"
                    }`}
                    placeholder="username/repository"
                    type="text"
                    value={repoUrl.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '')}
                    onChange={e => {
                      let val = e.target.value;
                      val = val.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '');
                      setRepoUrl(val);
                    }}
                    onKeyDown={handleKey}
                    disabled={loading}
                  />
                </div>
                <button
                  className="w-full sm:w-auto sm:ml-3 px-6 py-3 rounded-xl font-headline font-bold text-[11px] uppercase tracking-[0.2em] hover:opacity-95 hover:scale-[1.01] active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-90 flex-shrink-0 shadow-md"
                  style={{
                    backgroundColor: activeSample.ctaBg,
                    color: activeSample.ctaText,
                  }}
                  onClick={() => onAnalyze()}
                  disabled={loading || !repoUrl.trim()}
                >
                  <span>Explain</span>
                  <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                </button>
              </div>

              {error && (
                <div className="mt-4 p-3.5 rounded-xl text-red-200 text-sm font-body border border-red-400/30 bg-red-950/75 backdrop-blur-md text-center">
                  ⚠️ {error}
                </div>
              )}

              {/* Quick Example Chips */}
              <div className={`mt-4 flex flex-wrap items-center gap-2 ${chipJustifyClass}`}>
                <span
                  className={`font-mono text-[10px] uppercase tracking-[0.2em] mr-1 ${
                    isLightInk ? "text-zinc-700" : "text-zinc-300"
                  }`}
                >
                  Try:
                </span>
                {quickRepos.map((sampleRepo) => (
                  <button
                    key={sampleRepo}
                    type="button"
                    onClick={() => {
                      setRepoUrl(sampleRepo);
                      onAnalyze(sampleRepo);
                    }}
                    className={`px-3 py-1 rounded-full border font-mono text-[11px] transition-all backdrop-blur-md ${
                      isLightInk
                        ? "border-black/15 bg-white/65 hover:bg-white text-zinc-900"
                        : "border-white/20 bg-zinc-950/60 hover:bg-white/15 text-zinc-100"
                    }`}
                  >
                    {sampleRepo}
                  </button>
                ))}
              </div>

              {workspaceProps?.repositories?.length > 0 && (
                <div className={`mt-6 flex flex-col w-full ${chipJustifyClass}`}>
                  <span
                    className={`font-mono text-[10px] uppercase tracking-[0.22em] mb-2.5 ${
                      isLightInk ? "text-zinc-700" : "text-zinc-300"
                    }`}
                  >
                    Recent Repositories
                  </span>
                  <div className={`flex flex-wrap gap-2 ${chipJustifyClass}`}>
                    {workspaceProps.repositories.slice(0, 6).map(repo => {
                      const parts = repo.repo_url.replace(/\.git$/, "").split("/").filter(Boolean);
                      const name = parts[parts.length - 1] || repo.repo_url;
                      return (
                        <button
                          key={repo.id}
                          onClick={() => {
                            setRepoUrl(repo.repo_url);
                            onAnalyze(repo.repo_url);
                          }}
                          className={`px-3.5 py-1.5 rounded-full border transition-all text-xs font-medium flex items-center gap-1.5 backdrop-blur-md ${
                            isLightInk
                              ? "bg-white/75 border-black/15 hover:border-black/35 text-zinc-900"
                              : "bg-zinc-950/75 border-white/15 hover:border-white/40 text-zinc-100"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[14px] opacity-70">history</span>
                          {name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Bento Grid */}
      <section id="capabilities" className="w-full max-w-6xl mx-auto px-4 md:px-6 pt-12 pb-24 relative z-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4 border-b border-white/10 pb-6">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-zinc-400 block mb-2">
              01 / Capabilities
            </span>
            <h2 className="font-headline text-3xl md:text-4xl font-bold tracking-tight text-white">
              From raw tree to living architecture
            </h2>
          </div>
          <p className="text-sm text-zinc-400 max-w-sm font-light">
            Static scanning, framework detection, interactive tier diagrams, and grounded codebase Q&A.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <AnimatedListItem delay={0}>
            <div className="liquid-glass p-7 rounded-2xl flex flex-col justify-between h-auto md:h-72 group">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-zinc-400">
                  System Intelligence
                </span>
                <span className="material-symbols-outlined text-zinc-500 group-hover:text-white transition-colors">
                  account_tree
                </span>
              </div>
              <div className="mt-6 md:mt-0">
                <h3 className="font-headline text-2xl font-bold text-white leading-tight mb-3">
                  Instant Architecture Mapping
                </h3>
                <p className="font-body text-sm text-zinc-400 leading-relaxed font-light">
                  Visualize the skeleton of your project. We parse modules, API routes, and dependencies into an interactive map.
                </p>
              </div>
            </div>
          </AnimatedListItem>

          <AnimatedListItem delay={90}>
            <div className="liquid-glass p-7 rounded-2xl flex flex-col justify-between h-auto md:h-72 group">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-zinc-400">
                  Cognitive Parsing
                </span>
                <span className="material-symbols-outlined text-zinc-500 group-hover:text-white transition-colors">
                  neurology
                </span>
              </div>
              <div className="mt-6 md:mt-0">
                <h3 className="font-headline text-2xl font-bold text-white leading-tight mb-3">
                  Deep Semantics
                </h3>
                <p className="font-body text-sm text-zinc-400 leading-relaxed font-light">
                  Beyond syntax. RExplain surfaces the engineering intent behind folder structures, entry points, and data flow.
                </p>
              </div>
            </div>
          </AnimatedListItem>

          <AnimatedListItem delay={180}>
            <div className="liquid-glass p-7 rounded-2xl flex flex-col justify-between h-auto md:h-72 group">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-zinc-400">
                  Zero Config
                </span>
                <span className="material-symbols-outlined text-zinc-500 group-hover:text-white transition-colors">
                  bolt
                </span>
              </div>
              <div className="mt-6 md:mt-0">
                <h3 className="font-headline text-2xl font-bold text-white leading-tight mb-3">
                  Instant Access
                </h3>
                <p className="font-body text-sm text-zinc-400 leading-relaxed font-light">
                  Paste any public GitHub URL and explore immediately. No local clone, no CLI setup, no indexing wait.
                </p>
              </div>
            </div>
          </AnimatedListItem>
        </div>
      </section>

      {/* Workflows Section */}
      <section id="workflows" className="w-full max-w-6xl mx-auto px-4 md:px-6 pb-28 relative z-10">
        <div className="text-center mb-14">
          <span className="font-mono text-[10px] uppercase tracking-[0.26em] text-zinc-400 mb-3 block">
            02 / Workflows
          </span>
          <h2 className="font-headline text-3xl md:text-5xl font-extrabold text-white tracking-tight mb-4">
            Built for every dev workflow
          </h2>
          <p className="text-zinc-400 font-body text-base md:text-lg max-w-xl mx-auto font-light">
            One URL. Instant architectural clarity — no setup, no noise.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            {
              icon: "psychology_alt",
              title: 'The "I Totally Read the Codebase" Bluff',
              desc: "Drop a 50k-line repo into RExplain and grasp the full mental model in seconds. Ramp up on day one.",
            },
            {
              icon: "route",
              title: "The Spaghetti Code Autopsy",
              desc: "Untangle that open-source project where 40 files import each other. Your X-ray machine for complex dependencies.",
            },
            {
              icon: "local_fire_department",
              title: '"Roast My Architecture"',
              desc: "Paste any repo and ask the grounded codebase assistant to audit structure, coupling, and design trade-offs.",
            },
            {
              icon: "quiz",
              title: 'The "Vibe Coded" Interview Prep',
              desc: "Shipped fast with AI and need to explain every layer? Trace routes, models, and entry points effortlessly.",
            },
            {
              icon: "local_pizza",
              title: "The 3 AM Hackathon Savior",
              desc: "When nobody wants to dig through an unfamiliar library's internals at 3 AM. Ask directly with source citations.",
            },
            {
              icon: "flight_takeoff",
              title: "Architectural Tourism",
              desc: "Take a high-altitude tour over React or FastAPI's architecture without reading 100,000 lines by hand.",
            },
          ].map((item) => (
            <div
              key={item.title}
              className="liquid-glass p-6 rounded-2xl flex flex-col group"
            >
              <div className="flex items-center gap-3.5 mb-4">
                <div className="w-9 h-9 rounded-full border border-white/15 bg-white/5 flex items-center justify-center flex-shrink-0 group-hover:bg-white group-hover:text-zinc-950 transition-colors">
                  <span className="material-symbols-outlined !text-[18px]">{item.icon}</span>
                </div>
                <h3 className="font-headline text-base font-bold text-white leading-snug">
                  {item.title}
                </h3>
              </div>
              <p className="font-body text-sm text-zinc-400 leading-relaxed font-light">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      <footer className="relative z-10 border-t border-white/10 bg-zinc-950/80 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row justify-between items-center gap-6 py-10 px-6">
          <div className="flex items-center gap-6">
            <span className="text-base font-extrabold tracking-tight font-headline text-white">RExplain</span>
            <a
              href="https://github.com/swaekaa/rexplain"
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400 hover:text-white transition-colors flex items-center gap-1"
            >
              GitHub
              <span className="material-symbols-outlined !text-[12px]">open_in_new</span>
            </a>
          </div>
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
            © 2026 RExplain AI · Architectural Intelligence
          </div>
        </div>
      </footer>

      {/* Temporary Sample Switcher for selecting 1 of the 20 halftone backgrounds */}
      {!window.location.search.includes("preview=1") && (
        <HalftoneSamplePicker activeIndex={sampleIndex} setActiveIndex={setSampleIndex} />
      )}
    </div>
  );
}

// ─── Loading State ──────────────────────────────────────────────────────────
function LoadingState({ repoUrl }) {
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    const handleWaking = () => setWaking(true);
    window.addEventListener("backend-waking-up", handleWaking);
    return () => window.removeEventListener("backend-waking-up", handleWaking);
  }, []);

  const repoName = repoUrl ? repoUrl.split("/").slice(-2).join("/") : "repository";
  return (
    <div className="text-on-background font-body antialiased h-[100dvh] overflow-hidden flex flex-col bg-[#09090b]">
      <header className="fixed top-0 left-0 w-full z-50 flex justify-between items-center px-4 md:px-8 py-3 md:py-4 backdrop-blur-md border-b" style={{ background: 'var(--nav-bg)', borderColor: 'var(--nav-border)' }}>
        <div className="flex items-center gap-4 md:gap-8">
          <div className="flex items-center">
            <img src="/logo.png" alt="RExplain" className="h-7 md:h-8 object-contain" />
          </div>
          <nav className="hidden md:flex items-center gap-8 font-['Manrope'] text-sm tracking-tight font-medium">
            <a className="text-primary border-b-2 border-primary pb-1" href="#/">Analysis</a>
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <UserMenu />
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-6 bg-transparent relative mt-[64px]">
        <div className="w-full max-w-2xl flex flex-col items-center z-10">
          <div className="text-center space-y-8 mb-16">
            <div className="flex flex-col items-center">
              {/* Animated circular progress — replaces the spinning dot */}
              <div className="mb-8">
                <AnimatedCircularProgressBar
                  value={waking ? 45 : 72}
                  size={72}
                  stroke={5}
                  color="#a855f7"
                  trackColor="rgba(168,85,247,0.1)"
                  label={waking ? "…" : undefined}
                  animate
                  duration={2000}
                />
              </div>

              <div className="space-y-4 md:space-y-6">
                <div className="inline-flex items-center gap-2 md:gap-3 justify-center">
                  <div className="w-6 md:w-8 h-[1px] animate-pulse" style={{ background: 'var(--accent-burgundy)' }}></div>
                  <span className="text-[8px] md:text-[9px] uppercase tracking-[0.4em] font-bold animate-pulse" style={{ color: 'var(--accent-burgundy)' }}>System Insight</span>
                </div>
                <h1 className="text-4xl md:text-5xl font-headline font-extrabold tracking-tight leading-[1.1] text-primary animate-breathing">
                  {waking ? "Waking Backend" : "Analyzing"}<br />Repository
                </h1>
                <p className="text-secondary font-body text-sm md:text-base leading-relaxed font-light max-w-sm mx-auto opacity-80 px-4">
                  {waking ? "Render free tier takes ~50s to wake up. Retrying..." : "Mapping structural architecture and functional logic pathways."}
                </p>
              </div>
            </div>
          </div>

          <div className="w-64 h-[1px] bg-primary/10 overflow-hidden relative mb-16">
            <div className="absolute inset-0 w-1/3 h-full bg-accent-purple animate-shimmer"></div>
          </div>

          <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="liquid-glass p-6 h-32 flex flex-col justify-between rounded-xl group shadow-sm border border-outline/50">
              <div className="flex justify-between items-start">
                <span className="text-[9px] font-bold uppercase tracking-widest text-secondary/60">Repository</span>
                <span className="material-symbols-outlined text-secondary/40 group-hover:text-accent-purple transition-colors">folder</span>
              </div>
              <span className="text-2xl font-headline font-bold tracking-tight text-primary truncate">{repoName}</span>
            </div>
            <div className="liquid-glass p-6 h-32 flex flex-col justify-between rounded-xl group shadow-sm border border-outline/50">
              <div className="flex justify-between items-start">
                <span className="text-[9px] font-bold uppercase tracking-widest text-secondary/60">Source</span>
                <span className="material-symbols-outlined text-secondary/40 group-hover:text-accent-purple transition-colors">cloud</span>
              </div>
              <span className="text-2xl font-headline font-bold tracking-tight text-primary truncate">GitHub URL</span>
            </div>
          </div>
        </div>

        {/* Footer (Mini) */}
        <footer className="absolute bottom-8 left-0 right-0 text-center bg-transparent">
          <p className="text-[10px] text-secondary/30 uppercase tracking-[0.2em] font-bold">© 2026 • RExplain AI Systems</p>
        </footer>
      </main>
    </div>
  );
}

// ─── Confidence badge ────────────────────────────────────────────────────────
function ConfidenceBadge({ level }) {
  const cfg = {
    high: { bg: "bg-green-400/10", border: "border-green-400/20", color: "text-primary", dot: "bg-green-400", label: "High confidence" },
    medium: { bg: "bg-yellow-400/10", border: "border-yellow-400/20", color: "text-primary", dot: "bg-yellow-400", label: "Medium confidence" },
    low: { bg: "bg-red-400/10", border: "border-red-400/20", color: "text-primary", dot: "bg-red-400", label: "Low confidence" },
  };
  const { bg, border, color, dot, label } = cfg[level] || cfg.medium;
  return (
    <span className={`inline-flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest px-2 py-0.5 rounded border ${bg} ${border} ${color}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot} inline-block`} />
      {label}
    </span>
  );
}

// ─── Source pill ─────────────────────────────────────────────────────────────
function SourcePill({ path }) {
  const name = path.split("/").pop();
  return (
    <span
      title={path}
      className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border border-outline bg-primary/5 hover:bg-accent-purple/10 hover:border-accent-purple/40 hover:text-accent-purple transition-all cursor-pointer group"
    >
      <span className="material-symbols-outlined !text-[10px] text-primary group-hover:text-accent-purple transition-colors">description</span>
      {name}
    </span>
  );
}

// ─── Typing animation hook ────────────────────────────────────────────────────
function useTypewriter(fullText, speed = 14) {
  const [displayed, setDisplayed] = useState("");
  const [done, setDone] = useState(false);
  useEffect(() => {
    setDisplayed("");
    setDone(false);
    if (!fullText) return;
    let i = 0;
    const id = setInterval(() => {
      i++;
      setDisplayed(fullText.slice(0, i));
      if (i >= fullText.length) { clearInterval(id); setDone(true); }
    }, speed);
    return () => clearInterval(id);
  }, [fullText, speed]);
  return { displayed, done };
}

// ─── Assistant message bubble ─────────────────────────────────────────────────
function AssistantBubble({ msg, isLatest }) {
  // Only animate the most recent message once streaming is done
  const animate = isLatest && !msg._settled && !msg._streaming;
  const { displayed, done } = useTypewriter(animate ? msg.text : "", 10);
  const text = animate ? displayed : msg.text;
  const showCursor = animate && !done;

  // ── While SSE is still streaming: show a clean generating skeleton ──────────
  if (msg._streaming) {
    return (
      <div className="flex items-center gap-1.5 py-0.5 px-1">
        {[0, 1, 2].map(i => (
          <div key={i} className="w-1.5 h-1.5 rounded-full bg-accent-purple/70 animate-breathing" style={{ animationDelay: `${i * 0.18}s` }} />
        ))}
        <span className="text-[10px] text-accent-purple/70 tracking-widest font-bold uppercase ml-1">Generating…</span>
      </div>
    );
  }

  // ── Settled / typewriter state ───────────────────────────────────────────────
  const footerVisible = (done || !animate) && (msg.sources?.length > 0 || msg.confidence);

  return (
    <>
      <span className="whitespace-pre-wrap break-words text-primary font-medium">{text}</span>
      {showCursor && (
        <span className="inline-block w-0.5 h-[0.9em] bg-primary/50 ml-0.5 align-text-bottom animate-breathing" />
      )}
      {footerVisible && (
        <div className="mt-3 flex flex-wrap gap-1.5 items-center border-t border-outline pt-2.5">
          {msg.confidence && <ConfidenceBadge level={msg.confidence} />}
          {msg.sources?.map((src, si) => <SourcePill key={si} path={src} />)}
        </div>
      )}
    </>
  );
}

// ─── Chat Sidebar ───────────────────────────────────────────────────────────
function ChatSidebar({ repoUrl, ragReady, workspaceProps }) {
  const { token } = useAuth();
  const [input, setInput] = useState("");
  const [asking, setAsking] = useState(false);
  const bottomRef = useRef(null);
  const esRef = useRef(null);

  // Messages come directly from workspaceProps — no local copy, no double-render.
  const messages = workspaceProps?.messages || [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [workspaceProps?.messages]);

  useEffect(() => () => esRef.current?.close(), []);

  const handleResetChat = async () => {
    if (workspaceProps?.createThread && workspaceProps?.selectThread) {
      const thread = await workspaceProps.createThread(repoUrl);
      if (thread) workspaceProps.selectThread(thread);
    }
    setInput("");
    setAsking(false);
    if (esRef.current) esRef.current.close();
  };

  const ask = async () => {
    const q = input.trim();
    if (!q || asking) return;

    // Auto-create a thread if none is active.
    let activeThreadId = workspaceProps?.currentThreadId;
    if (!activeThreadId && workspaceProps?.ensureThread) {
      const words = q.split(/\s+/).slice(0, 6).join(" ");
      const autoTitle = words.length > 3 ? words : "New Conversation";
      activeThreadId = await workspaceProps.ensureThread(repoUrl, autoTitle);
    }

    // Capture thread ownership at start of request — prevents stale stream writes.
    const ownThreadId = workspaceProps?.currentThreadId;

    // Add user message directly to workspace (single source of truth).
    const userMsgId = Date.now();
    workspaceProps?.addOptimisticMessage?.("user", q, userMsgId);
    setInput("");
    setAsking(true);

    // Add assistant placeholder.
    const placeholderId = userMsgId + 1;
    workspaceProps?.addOptimisticMessage?.("assistant", "", placeholderId);
    workspaceProps?.updateMessage?.(placeholderId, { sources: [], confidence: "medium", _streaming: true });

    // Helper: resolve the placeholder.
    const resolve = (text, sources = [], confidence = "medium") => {
      // Guard: only update if we still own this thread.
      if (ownThreadId !== workspaceProps?.currentThreadId) return;
      workspaceProps?.updateMessage?.(placeholderId, { text, sources, confidence, _streaming: false, _settled: false });
      setAsking(false);

      // Persist to backend.
      const syncThreadId = workspaceProps?.currentThreadId || activeThreadId;
      if (syncThreadId && token) {
        axios.post(`${API_URL}/threads/${syncThreadId}/sync`, {
          user_content: q,
          assistant_content: text
        }, { headers: { Authorization: `Bearer ${token}` } })
        .catch(err => console.error("Sync error:", err))
        .finally(() => {
          if (workspaceProps?.refreshThreads) workspaceProps.refreshThreads(true);
        });
      }
    };

    const resolveError = (text) => {
      if (ownThreadId !== workspaceProps?.currentThreadId) return;
      workspaceProps?.updateMessage?.(placeholderId, { role: "error", text, _streaming: false });
      setAsking(false);
    };

    // 3. Try streaming first (SSE), fall back to blocking POST
    if (typeof EventSource !== "undefined" && ragReady) {
      let accText = "";
      let accSources = [];
      let accConfidence = "medium";
      console.log("API URL:", API_URL);
      const streamUrl = `${API_URL}/chat/stream?repo_url=${encodeURIComponent(repoUrl)}&question=${encodeURIComponent(q)}`;
      const es = new EventSource(streamUrl);
      esRef.current = es;

      es.onmessage = (e) => {
        // Guard: discard chunks if user switched thread.
        if (ownThreadId !== workspaceProps?.currentThreadId) {
          es.close();
          return;
        }
        const data = e.data;
        if (data === "[DONE]") {
          es.close();
          let finalText = accText;
          try {
            const cleaned = accText.trim().replace(/^```(?:json)?\s*/m, "").replace(/```\s*$/m, "").trim();
            const parsed = JSON.parse(cleaned);
            if (parsed && typeof parsed.answer === "string" && parsed.answer.trim()) {
              finalText = parsed.answer.trim();
            }
          } catch (_) {
            const m = accText.match(/"answer"\s*:\s*"((?:[^"\\]|\\.)*)"/s);
            if (m) finalText = m[1].replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
          }
          workspaceProps?.updateMessage?.(placeholderId, { text: finalText, _streaming: false, _settled: false });
          setAsking(false);

          // Persist to backend.
          const syncThreadId = workspaceProps?.currentThreadId || activeThreadId;
          if (syncThreadId && token) {
            axios.post(`${API_URL}/threads/${syncThreadId}/sync`, {
              user_content: q,
              assistant_content: finalText,
              sources: accSources,
              confidence: accConfidence
            }, { headers: { Authorization: `Bearer ${token}` } })
            .catch(err => console.error("Sync error:", err))
            .finally(() => {
              if (workspaceProps?.refreshThreads) workspaceProps.refreshThreads(true);
            });
          }
          return;
        }
        if (data.startsWith("[META] ")) {
          try {
            const meta = JSON.parse(data.slice(7));
            accSources = meta.sources || [];
            accConfidence = meta.confidence || "medium";
            workspaceProps?.updateMessage?.(placeholderId, { sources: accSources, confidence: accConfidence });
          } catch (_) { }
          return;
        }
        accText += data.replace(/\\n/g, "\n");
        workspaceProps?.updateMessage?.(placeholderId, { text: accText });
      };

      es.onerror = async () => {
        es.close();
        if (accText) {
          // Already have partial text — settle it
          resolve(accText);
        } else {
          // SSE failed with nothing — fall back to blocking POST
          try {
            console.log("API URL:", API_URL);
            const res = await axios.post(`${API_URL}/chat/`, { repo_url: repoUrl, question: q });
            console.log("Response:", res.data);
            resolve(res.data.answer, res.data.sources || [], res.data.confidence || "medium");
          } catch (err) {
            console.error("API Error:", err);
            if (err.response) {
              console.error("Backend response:", err.response.data);
            }
            resolveError(err.response?.data?.detail || "Backend not reachable. Try again.");
          }
        }
      };
      return;
    }

    // 4. Non-streaming path (no EventSource or RAG not ready)
    try {
      console.log("API URL:", API_URL);
      const res = await axios.post(`${API_URL}/chat/`, { repo_url: repoUrl, question: q });
      console.log("Response:", res.data);
      resolve(res.data.answer, res.data.sources || [], res.data.confidence || "medium");
    } catch (err) {
      console.error("API Error:", err);
      if (err.response) {
        console.error("Backend response:", err.response.data);
      }
      resolveError(err.response?.data?.detail || "Backend not reachable. Try again.");
    }
  };

  const handleKey = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); } };

  const latestAssistantIdx = messages.reduce((acc, m, i) => m.role === "assistant" ? i : acc, -1);

  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: "transparent", position: "relative" }}>
      <div className="p-4 md:p-8 pb-3 md:pb-4 flex items-center justify-between border-b border-outline flex-shrink-0 relative z-20 bg-transparent backdrop-blur-md">
        <div className="flex items-center gap-2 md:gap-3">
          <div className="w-6 h-6 md:w-8 md:h-8 rounded-full bg-accent-purple/20 flex items-center justify-center">
            <span className="material-symbols-outlined text-accent-purple !text-base md:!text-lg">auto_awesome</span>
          </div>
          <span className="text-[9px] md:text-[10px] font-bold uppercase tracking-[0.3em] text-primary">Assistant Core</span>
        </div>
        <button onClick={handleResetChat} title="New Thread" className="text-secondary/60 hover:text-accent-purple transition-colors flex items-center justify-center p-1.5 md:p-2 rounded-lg hover:bg-primary/10 active:scale-95">
          <span className="material-symbols-outlined">add</span>
        </button>
      </div>

      {(workspaceProps?.loadingMessages || workspaceProps?.isRepoSwitching) && (
        <div className="w-full h-[2px] bg-transparent relative overflow-hidden flex-shrink-0 z-30 -mb-[2px]">
          <div className="absolute top-0 bottom-0 left-0 w-1/3 bg-accent-purple animate-shimmer" />
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-4 md:px-8 py-4 md:py-6 space-y-4 md:space-y-6 scroll-hide">
        {!workspaceProps?.loadingMessages && messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-4 opacity-70">
            <span className="material-symbols-outlined text-3xl text-primary">forum</span>
            <p className="text-xs text-primary text-center max-w-[200px] font-body leading-relaxed font-medium">
              Ask about files, functions, frameworks, API routes, or architecture.
            </p>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={msg._id ?? i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {msg.role === "user" && (
              <div className="p-4 rounded-xl max-w-[85%] bg-primary/5 backdrop-blur-md border border-outline text-primary font-body text-sm leading-relaxed">
                {msg.text}
              </div>
            )}
            {msg.role === "assistant" && (
              <div className="p-4 rounded-xl max-w-[85%] bg-accent-purple/10 border border-accent-purple/60 backdrop-blur-md text-primary font-body text-sm leading-relaxed shadow-sm">
                <AssistantBubble msg={msg} isLatest={i === latestAssistantIdx} />
              </div>
            )}
            {msg.role === "error" && (
              <div className="p-4 rounded-xl max-w-[85%] bg-red-500/10 border border-red-500/20 text-red-400 font-body text-sm leading-relaxed">
                ⚠️ {msg.text}
              </div>
            )}
          </div>
        ))}


        <div ref={bottomRef} />
      </div>

      <ProgressiveBlur direction="top" size={120} className="top-[72px]" zIndex={10} />
      <ProgressiveBlur direction="bottom" size={160} className="bottom-[80px] md:bottom-[90px]" zIndex={10} />

      <div className="p-4 md:p-6 bg-transparent border-t border-outline flex-shrink-0 pb-[env(safe-area-inset-bottom,16px)] relative z-20 backdrop-blur-md">
        <div className="relative group">
          <textarea
            rows={1}
            className="w-full bg-[color:var(--surface-input)] border border-outline rounded-xl py-3 md:py-4 pl-4 md:pl-5 pr-12 md:pr-14 text-sm focus:outline-none focus:ring-1 focus:ring-accent-purple/30 focus:border-accent-purple/50 transition-all placeholder:text-primary/70 text-primary font-body resize-none overflow-hidden min-h-[48px] max-h-[120px]"
            placeholder="Ask about architecture..."
            value={input}
            onChange={e => {
              setInput(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
            }}
            onKeyDown={handleKey}
            disabled={asking}
          />
          <button
            className="absolute right-2 md:right-3 bottom-2 md:top-1/2 md:-translate-y-1/2 w-8 h-8 bg-primary text-background rounded-lg flex items-center justify-center hover:bg-accent-purple hover:text-white transition-colors disabled:opacity-50 disabled:bg-primary/50 active:scale-95"
            onClick={ask}
            disabled={asking || !input.trim()}
          >
            <span className="material-symbols-outlined !text-sm">arrow_upward</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Analysis View — Split Screen ───────────────────────────────────────────

function AnalysisView({ result, repoUrl, onReset, workspaceProps, analyze, setRepoUrl }) {
  const { isAuthenticated } = useAuth();
  const {
    repositories, threads, currentThreadId, loadingThreads,
    selectRepo, selectThread, createThread, renameThread, deleteThread, currentRepoUrl
  } = workspaceProps || {};
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const fw = result.framework_detection || {};
  const scan = result.scan_results || {};
  const langs = Object.entries(scan.languages || {}).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const commits = result.metadata?.commits || [];
  const repoName = repoUrl.replace("https://github.com/", "").replace("http://github.com/", "");
  const stackItems = [
    { label: "Backend", value: fw.backend_framework, icon: "terminal" },
    { label: "Frontend", value: fw.frontend_framework, icon: "web_asset" },
    { label: "Database", value: fw.database, icon: "database" },
  ];

  const [splitPct, setSplitPct] = useState(60);
  const [previewFile, setPreviewFile] = useState(null);
  const [diagramView, setDiagramView] = useState("interactive");
  const dragging = useRef(false);
  const containerRef = useRef(null);

  const onDividerDown = useCallback((e) => {
    e.preventDefault();
    dragging.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  useEffect(() => {
    const onMove = (e) => {
      if (!dragging.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      // Limits: analysis minimum 45%, chatbot minimum 20%
      setSplitPct(Math.min(80, Math.max(45, pct)));
    };
    const onUp = () => {
      if (dragging.current) {
        dragging.current = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
  }, []);

  const [isMobile, setIsMobile] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Close chat drawer when switching to desktop
  useEffect(() => { if (!isMobile) setChatOpen(false); }, [isMobile]);

  return (
    <div className="text-on-background font-body antialiased h-[100dvh] overflow-hidden flex flex-col bg-[#09090b]">
      <header className="fixed top-0 left-0 w-full z-50 flex justify-between items-center px-4 md:px-8 py-3 md:py-4 backdrop-blur-md border-b" style={{ background: 'var(--nav-bg)', borderColor: 'var(--nav-border)' }}>
        <div className="flex items-center gap-4 md:gap-8">
          <div className="flex items-center">
            <img src="/logo.png" alt="RExplain" className="h-7 md:h-8 object-contain" />
          </div>
          <nav className="hidden md:flex items-center gap-8 font-['Manrope'] text-sm tracking-tight font-medium">
            <a className="text-primary border-b-2 border-primary pb-1" href="#/">Analysis</a>
          </nav>
        </div>
        <div className="flex items-center gap-3 md:gap-4">
          <button onClick={onReset} className="px-4 md:px-5 py-2 text-[10px] md:text-xs font-bold uppercase tracking-widest hover:text-white transition-colors duration-200 text-zinc-300 border border-outline md:border-none rounded-lg md:rounded-none bg-primary/5 md:bg-transparent active:scale-95">New Analysis</button>
          <UserMenu />
        </div>
      </header>

      <div ref={containerRef} className="flex flex-row flex-1 overflow-hidden" style={{ marginTop: isMobile ? '56px' : '64px' }}>
        {/* Workspace Sidebar (authenticated users only) */}
        {isAuthenticated && !isMobile && (
          <WorkspaceSidebar
            currentRepoUrl={currentRepoUrl || repoUrl}
            currentThreadId={currentThreadId}
            onSelectRepo={(url) => { 
              if (setRepoUrl) setRepoUrl(url);
              if (selectRepo) selectRepo(url); 
              if (analyze) analyze(url);
            }}
            onSelectThread={(t) => {
              if (t.repo_url && t.repo_url !== (currentRepoUrl || repoUrl)) {
                // Always call analyze() so the analysis panel updates to the new repo.
                // Backend caches results so this is fast for previously-analyzed repos.
                if (setRepoUrl) setRepoUrl(t.repo_url);
                if (analyze) analyze(t.repo_url, t.id);
              } else {
                if (selectThread) selectThread(t);
              }
            }}
            onNewThread={async () => {
              if (createThread && selectThread) {
                const thread = await createThread(repoUrl);
                if (thread) selectThread(thread);
              }
            }}
            onDeleteThread={(id) => { if (deleteThread) deleteThread(id); }}
            onRenameThread={(id, title) => { if (renameThread) renameThread(id, title); }}
            threads={threads || []}
            repositories={repositories || []}
            loadingThreads={loadingThreads || false}
            isRepoSwitching={workspaceProps?.isRepoSwitching || false}
            collapsed={sidebarCollapsed}
            onToggle={() => setSidebarCollapsed(c => !c)}
          />
        )}
        {/* Main content columns */}
        <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
        {/* Left Side: Analysis Content */}
        <main
          style={isMobile
            ? { width: '100%', flex: '1 1 0', overflowY: 'auto' }
            : { flex: `0 0 ${splitPct}%`, width: `${splitPct}%`, overflowY: 'auto' }}
          className="scroll-hide md:border-r border-outline/40"
        >
          <div className="w-full px-4 md:px-6 pt-8 md:pt-20 pb-28 md:pb-24 max-w-[100vw] overflow-x-hidden">

            {/* Hero Analysis Header */}
            <section className="mb-10 md:mb-16 space-y-3 md:space-y-4 animate-reveal-up">
              <div className="inline-flex items-center gap-2 md:gap-3 mb-1">
                <div className="w-6 md:w-8 h-[1px]" style={{ background: '#800020' }}></div>
                <span className="text-[8px] md:text-[9px] uppercase tracking-[0.4em] font-bold" style={{ color: '#800020' }}>Structural Mapping</span>
              </div>
              <h1 className="text-5xl md:text-7xl font-headline font-extrabold tracking-tight leading-[1.1] text-primary break-all">
                {repoName}
              </h1>
              <h2 className="text-2xl md:text-3xl font-headline font-bold tracking-tight text-secondary/80">
                Repository Analysis
              </h2>
              <p className="text-primary font-body text-sm md:text-base leading-relaxed font-light break-words mt-4">
                Breakdown of <a href={repoUrl.startsWith('http') ? repoUrl : `https://github.com/${repoUrl}`} target="_blank" rel="noopener noreferrer" className="font-bold border-b pb-[1px] hover:opacity-80 transition-opacity duration-300 break-all" style={{ color: '#800020', borderColor: 'rgba(128,0,32,0.3)' }}>{repoName}</a>. Analyzed in <span className="font-medium text-primary drop-shadow-none">{result._elapsed || "~5"}s</span>.
              </p>
            </section>

            {/* Repo Stats */}
            <section className="mb-8 md:mb-12 animate-reveal-up" style={{ animationDelay: '0.2s' }}>
              <div className="liquid-glass p-6 md:p-8 flex flex-col gap-4 md:gap-6 shadow-sm rounded-xl">
                <div className="space-y-1">
                  <span className="block text-[8px] md:text-[9px] uppercase tracking-[0.3em] text-secondary/60 font-bold">Comprehensive Scan</span>
                  <h2 className="text-3xl md:text-4xl font-headline font-bold tracking-tight text-primary">
                    {scan.total_files?.toLocaleString() || 0} <span className="text-lg md:text-xl font-light text-secondary/60 drop-shadow-none">files</span>
                  </h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  {langs.map(([ext, count]) => (
                    <span key={ext} className="px-4 py-1.5 bg-primary/5 border border-outline text-secondary text-[9px] font-bold tracking-[0.1em] uppercase">
                      {ext} ({count})
                    </span>
                  ))}
                </div>
              </div>
            </section>

            {/* File Types Graph */}
            {langs.length > 0 && (
              <section className="mb-12 animate-reveal-up" style={{ animationDelay: '0.2s' }}>
                <SectionHeader label="File Distribution" />
                <div className="liquid-glass p-6 rounded-xl relative overflow-hidden">
                  <FileTypesGraph langs={langs} />
                </div>
              </section>
            )}

            {/* Commit Activity Graph */}
            <section className="mb-12 animate-reveal-up" style={{ animationDelay: '0.3s' }}>
              <SectionHeader label="Commit Activity" />
              <div className="liquid-glass p-6 rounded-xl relative overflow-hidden">
                {commits && commits.length > 0 ? (
                  <CommitGraph commits={commits} />
                ) : (
                  <div className="flex flex-col items-center gap-2 py-8 opacity-50">
                    <span className="material-symbols-outlined text-3xl text-secondary">commit</span>
                    <p className="text-secondary font-body text-sm">Re-analyze to load commit history</p>
                  </div>
                )}
              </div>
            </section>

            {/* Tech Stack */}
            <section className="mb-10 md:mb-16 animate-reveal-up" style={{ animationDelay: '0.4s' }}>
              <SectionHeader label="Ecosystem" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4">
                {stackItems.map(({ label, value, icon }) => (
                  <div key={label} className="liquid-glass p-5 md:p-6 h-auto sm:h-40 flex sm:flex-col justify-between items-center sm:items-stretch group rounded-xl gap-2 sm:gap-0">
                    <div className="flex sm:justify-between items-center sm:items-start w-full sm:w-auto gap-3 sm:gap-0">
                      <span className="material-symbols-outlined text-secondary/40 group-hover:text-accent-purple transition-colors order-first sm:order-last">{icon}</span>
                      <span className="text-[9px] font-bold uppercase tracking-widest text-secondary/60">{label}</span>
                    </div>
                    <span className="text-xl md:text-2xl font-headline font-bold tracking-tight text-primary group-hover:text-accent-purple transition-all duration-300 w-full text-right sm:text-left truncate">{value || "Not detected"}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* System Diagram */}
            <section className="mb-16 animate-reveal-up" style={{ animationDelay: '0.6s' }}>
              {/* Tab header */}
              <div className="flex items-center gap-4 mb-8">
                <div className="flex items-center gap-4 flex-1">
                  <h3 className="text-[9px] uppercase tracking-[0.3em] text-secondary/60 font-bold whitespace-nowrap">System Diagram</h3>
                  <div className="h-[1px] w-full bg-outline" />
                </div>
                <div className="flex items-center gap-1 bg-primary/5 border border-outline rounded-lg p-1 flex-shrink-0">
                  <button
                    onClick={() => setDiagramView("interactive")}
                    className={`px-3 py-1.5 rounded text-[9px] font-bold uppercase tracking-widest transition-all ${diagramView === "interactive"
                        ? "bg-accent-purple text-white"
                        : "text-secondary/40 hover:text-primary"
                      }`}
                  >
                    Interactive
                  </button>
                  <button
                    onClick={() => setDiagramView("static")}
                    className={`px-3 py-1.5 rounded text-[9px] font-bold uppercase tracking-widest transition-all ${diagramView === "static"
                        ? "bg-primary/10 text-primary"
                        : "text-secondary/40 hover:text-primary"
                      }`}
                  >
                    Classic
                  </button>
                </div>
              </div>

              {diagramView === "interactive" ? (
                <div className="liquid-glass rounded-xl overflow-hidden">
                  <InteractiveDiagram
                    graphData={result.interactive_graph}
                    fallbackData={result}
                    onFileClick={(filePath) => setPreviewFile(filePath)}
                  />
                </div>
              ) : (
                <div className="rounded-xl overflow-x-auto scroll-hide" style={{ background: 'var(--diagram-bg)', border: '1px solid var(--diagram-border)', padding: '2rem' }}>
                  <div className="min-w-max md:min-w-0 flex items-center justify-center" style={{ background: 'var(--diagram-bg)' }}>
                    {result.diagram ? (
                      <img src={result.diagram} alt="Architecture Diagram" className="max-w-none md:max-w-full h-auto object-contain rounded" style={{ display: 'block' }} />
                    ) : (
                      <div className="flex flex-col items-center gap-3 py-12 opacity-50">
                        <span className="material-symbols-outlined text-3xl text-secondary">schema</span>
                        <p className="text-secondary font-body text-sm font-medium tracking-wide">No system diagram available</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* AI Explanation */}
            <section className="mb-10 md:mb-16 animate-reveal-up" style={{ animationDelay: '0.6s' }}>
              <SectionHeader label="AI Interpretation" />
              <div className="liquid-glass p-6 md:p-8 rounded-xl">
                <p className="text-sm font-body leading-[1.75] text-primary mb-5 font-light">{result.ai_explanation}</p>
                {result.folder_explanations && Object.keys(result.folder_explanations).length > 0 && (
                  <div className="flex flex-col gap-3 mb-4">
                    {Object.entries(result.folder_explanations).slice(0, 4).map(([folder, desc]) => {
                      const [label] = desc.split(" — ");
                      return (
                        <div key={folder} className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 text-sm">
                          <code className="w-fit text-[10px] font-bold uppercase tracking-widest bg-primary/5 border border-outline px-2 py-1 text-primary rounded">/{folder}</code>
                          <span className="text-primary font-medium">{label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="flex items-center gap-3 border-t border-outline pt-4">
                  <span className="material-symbols-outlined text-secondary/40 text-sm">verified</span>
                  <span className="text-[8px] md:text-[9px] font-bold uppercase tracking-[0.2em] text-secondary/40">Static Analysis • Pattern Detection</span>
                </div>
              </div>
            </section>

            {/* API Routes */}
            {result.api_routes?.length > 0 && (
              <section className="mb-10 md:mb-16 animate-reveal-up" style={{ animationDelay: '0.6s' }}>
                <SectionHeader label={`API Surface · ${result.api_routes.length} routes`} />
                <div className="flex flex-col gap-2">
                  {result.api_routes.slice(0, 10).map((route, i) => {
                    const [method, ...rest] = route.split(" ");
                    const cls = methodBg(method);
                    return (
                      <div key={i} className="liquid-glass p-3 md:p-4 rounded-lg flex items-center gap-3 md:gap-4 overflow-hidden">
                        <span className={`flex-shrink-0 text-[8px] md:text-[9px] font-headline font-bold uppercase tracking-widest px-2 md:px-3 py-1 rounded border ${cls} min-w-[48px] md:min-w-[54px] text-center`}>
                          {method}
                        </span>
                        <code className="text-xs md:text-sm text-primary font-mono font-medium truncate">{rest.join(" ")}</code>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Key Files */}
            {result.important_files?.length > 0 && (
              <section className="mb-10 md:mb-16 animate-reveal-up" style={{ animationDelay: '0.6s' }}>
                <SectionHeader label="Core Entry Points" />
                <div className="space-y-3">
                  {result.important_files.slice(0, 6).map((file, i) => {
                    const name = file.split("/").pop();
                    const icon = name.includes("Dockerfile") ? "deployed_code" : file.startsWith(".github") ? "hub" : name.endsWith(".json") ? "data_object" : name.endsWith(".py") ? "terminal" : "description";
                    return (
                      <div key={i} onClick={() => setPreviewFile(file)} className="group liquid-glass p-4 md:p-5 rounded-xl flex justify-between items-center hover:bg-primary/[0.05] transition-all cursor-pointer">
                        <div className="flex items-center gap-3 md:gap-4 overflow-hidden">
                          <div className="flex-shrink-0 w-8 h-8 md:w-10 md:h-10 flex items-center justify-center bg-primary/5 group-hover:bg-accent-purple transition-colors rounded-lg">
                            <span className="material-symbols-outlined text-secondary/60 group-hover:text-white text-sm md:text-base">{icon}</span>
                          </div>
                          <div className="flex flex-col overflow-hidden">
                            <span className="text-sm font-bold font-headline tracking-tight text-primary truncate">{name}</span>
                            <span className="text-[9px] md:text-[10px] text-secondary/60 font-medium uppercase tracking-wider truncate">{file}</span>
                          </div>
                        </div>
                        <span className="material-symbols-outlined text-secondary/20 group-hover:text-[#800020] transition-all flex-shrink-0 ml-2">arrow_forward</span>
                      </div>
                    )
                  })}
                </div>
              </section>
            )}

            {previewFile && <FilePreviewModal repoUrl={repoUrl} filePath={previewFile} onClose={() => setPreviewFile(null)} />}



            {/* Entry Points */}
            {result.entry_points?.length > 0 && (
              <section className="mb-10 md:mb-16 animate-reveal-up" style={{ animationDelay: '0.6s' }}>
                <SectionHeader label="Entry Points" />
                <div className="flex flex-wrap gap-2">
                  {result.entry_points.map(ep => (
                    <div key={ep} onClick={() => setPreviewFile(ep)}
                      className="liquid-glass px-3 md:px-4 py-2 rounded-lg flex items-center gap-2 cursor-pointer hover:bg-primary/5 transition-colors">
                      <span className="material-symbols-outlined text-accent-purple !text-sm md:!text-base">play_circle</span>
                      <span className="text-xs md:text-sm font-medium text-primary font-body truncate">{ep}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* README */}
            {result.readme && (
              <section className="mb-10 md:mb-16 animate-reveal-up" style={{ animationDelay: '0.6s' }}>
                <SectionHeader label="README · Documentation" />
                <div className="liquid-glass p-4 md:p-8 rounded-xl overflow-x-auto">
                  <div className="readme-prose max-w-none text-sm md:text-base">
                    <ReactMarkdown>{result.readme}</ReactMarkdown>
                  </div>
                </div>
              </section>
            )}

            {/* Footer (Mini) */}
            <footer className="pt-12 text-center bg-transparent">
              <p className="text-[10px] text-secondary/30 uppercase tracking-[0.2em] font-bold">© 2026 • RExplain AI Systems</p>
            </footer>

            <ProgressiveBlur direction="bottom" size={100} zIndex={10} />
          </div>
        </main>

        {/* DIVIDER */}
        {!isMobile && (
          <div
            onMouseDown={onDividerDown}
            className="w-1.5 flex-shrink-0 cursor-col-resize flex items-center justify-center z-10 transition-colors hover:bg-primary/5"
          >
            <div className="w-0.5 h-10 rounded-full bg-primary/20 pointer-events-none" />
          </div>
        )}

        {/* Desktop: Right Side AI Chat */}
        {!isMobile && (
          <aside style={{ flex: `0 0 ${100 - splitPct}%`, width: `${100 - splitPct}%`, minWidth: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <ChatSidebar repoUrl={result.repo_url || repoUrl} ragReady={result.rag_ready} workspaceProps={workspaceProps} />
          </aside>
        )}
      </div>

      {/* Mobile: Floating Chat Button */}
      {isMobile && (
        <>
          {/* FAB */}
          <button
            onClick={() => setChatOpen(true)}
            className="fixed bottom-6 right-6 z-50 w-14 h-14 rounded-full bg-accent-purple shadow-[0_8px_32px_rgba(168,85,247,0.5)] flex items-center justify-center active:scale-95 transition-transform"
            aria-label="Open AI Chat"
          >
            <span className="material-symbols-outlined text-white !text-2xl">auto_awesome</span>
          </button>

          {/* Slide-up drawer backdrop */}
          {chatOpen && (
            <div
              className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
              onClick={() => setChatOpen(false)}
            />
          )}

          {/* Slide-up drawer */}
          <div
            className="fixed left-0 right-0 bottom-0 z-50 flex flex-col bg-background border-t border-outline rounded-t-2xl shadow-[0_-8px_40px_rgba(0,0,0,0.1)] transition-transform duration-300 ease-out"
            style={{
              height: '85dvh',
              transform: chatOpen ? 'translateY(0)' : 'translateY(105%)',
            }}
          >
            {/* Drawer handle + header */}
            <div className="flex items-center justify-between px-5 pt-4 pb-3 flex-shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-accent-purple/20 flex items-center justify-center">
                  <span className="material-symbols-outlined text-accent-purple !text-base">auto_awesome</span>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-secondary/50">AI Assistant</span>
              </div>
              <button
                onClick={() => setChatOpen(false)}
                className="w-8 h-8 rounded-full bg-primary/5 flex items-center justify-center hover:bg-primary/10 transition-colors active:scale-95"
                aria-label="Close chat"
              >
                <span className="material-symbols-outlined text-secondary !text-lg">close</span>
              </button>
            </div>
            <div className="flex-1 overflow-hidden">
              <ChatSidebar repoUrl={result.repo_url || repoUrl} ragReady={result.rag_ready} workspaceProps={workspaceProps} />
            </div>
          </div>
        </>
      )}
      </div>{/* end containerRef (sidebar + content) */}
    </div>
  );
}

// ─── Section header helper ──────────────────────────────────────────────────
function SectionHeader({ label }) {
  return (
    <div className="flex items-center gap-4 mb-8">
      <div className="flex items-center gap-2 flex-shrink-0">
        <div className="w-1 h-3 rounded-full" style={{ background: '#800020', opacity: 0.7 }}></div>
        <h3 className="text-[9px] uppercase tracking-[0.3em] text-secondary/60 font-bold whitespace-nowrap">{label}</h3>
      </div>
      <div className="h-[1px] w-full bg-outline"></div>
    </div>
  );
}

// ─── App Root ───────────────────────────────────────────────────────────────
export default function App() {
  const { token, isAuthenticated } = useAuth();
  const workspace = useWorkspace();

  useEffect(() => {
    (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await axios.get(`${API_URL}/health`, { timeout: 8000 });
          if (res.data.status === "ok") return;
        } catch (_) {
          if (attempt < 2) await new Promise(r => setTimeout(r, 3000));
        }
      }
    })();
  }, []);

  const [repoUrl, setRepoUrl] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [isAnalyzingInBackground, setIsAnalyzingInBackground] = useState(false);
  const [error, setError] = useState(null);

  const analyze = async (urlToAnalyze = repoUrl, targetThreadId = null) => {
    if (typeof urlToAnalyze !== "string") {
      urlToAnalyze = repoUrl;
    }
    const trimmed = urlToAnalyze.trim();
    if (!trimmed) return;

    const cleaned = trimmed
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./, '')
      .replace(/^github\.com\//, '')
      .replace(/\.git$/, '')
      .replace(/\/$/, '');
    const parts = cleaned.split('/').filter(Boolean);
    if (!cleaned.includes('/') || parts.length < 2) {
      setError('Invalid format. Please enter a valid GitHub repository (e.g., username/repository).');
      return;
    }

    const [owner, repo] = parts;
    try {
      const ghCheck = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
        headers: { 'Accept': 'application/vnd.github.v3+json' },
        signal: AbortSignal.timeout(8000),
      });
      if (ghCheck.status === 404) {
        setError(`Repository "${owner}/${repo}" was not found on GitHub. Please check the URL and try again.`);
        return;
      }
      if (ghCheck.status === 403) {
        const rateLimitRemaining = ghCheck.headers.get('x-ratelimit-remaining');
        if (rateLimitRemaining === '0') {
          console.warn('[pre-check] GitHub API rate limit hit on frontend, proceeding to backend.');
        } else {
          setError(`Repository "${owner}/${repo}" is private or access is restricted. Only public repositories are supported.`);
          return;
        }
      } else if (ghCheck.status === 451) {
        setError(`Repository "${owner}/${repo}" is private or access is restricted. Only public repositories are supported.`);
        return;
      }
    } catch (_ghErr) {
      console.warn('[pre-check] GitHub API unreachable, proceeding to backend:', _ghErr);
    }

    setLoading(true);
    setResult(null);
    setError(null);
    if (workspace && workspace.selectRepo && urlToAnalyze.trim() !== workspace.currentRepoUrl) {
      workspace.selectRepo(urlToAnalyze.trim());
    }
    const t0 = Date.now();
    try {
      console.log("API URL:", API_URL);
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.post(`${API_URL}/analyze/`, { repo_url: urlToAnalyze.trim() }, {
        timeout: 180000,
        headers,
      });
      console.log("Response:", res.data);
      const data = { ...res.data, _elapsed: ((Date.now() - t0) / 1000).toFixed(1) };
      setResult(data);

      // If authenticated, update workspace (repo history + threads)
      if (isAuthenticated && data.repo_url) {
        await workspace.onAnalysisComplete(data.repo_url, targetThreadId || data.initial_thread_id);
      }
    } catch (err) {
      console.error("API Error:", err);
      if (err.response) console.error("Backend response:", err.response.data);
      const status = err.response?.status;
      const detail = err.response?.data?.detail;
      if (status === 400) {
        setError(detail || "Invalid repository format. Please enter a valid GitHub URL (e.g., username/repository).");
      } else if (status === 403) {
        setError("Repository is private or inaccessible. Only public repositories are supported.");
      } else if (status === 404) {
        setError("Repository not found. Please check the URL and try again.");
      } else if (!err.response) {
        setError("Backend not reachable. Please try again in a moment.");
      } else {
        setError(detail || "Analysis failed. Please try again.");
      }
    }
    setLoading(false);
    setIsAnalyzingInBackground(false);
  };

  const reset = () => { setResult(null); setError(null); };

  const enhancedWorkspace = workspace ? {
    ...workspace,
    loadingMessages: workspace.loadingMessages || isAnalyzingInBackground,
  } : workspace;

  return (
    <>
      {loading ? (
        <LoadingState repoUrl={repoUrl} />
      ) : result ? (
        <AnalysisView result={result} repoUrl={repoUrl} onReset={reset} workspaceProps={enhancedWorkspace} analyze={analyze} setRepoUrl={setRepoUrl} />
      ) : (
        <LandingPage repoUrl={repoUrl} setRepoUrl={setRepoUrl} onAnalyze={analyze} loading={loading} error={error} workspaceProps={enhancedWorkspace} />
      )}
    </>
  );
}