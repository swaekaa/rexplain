import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import ReactMarkdown from "react-markdown";
import { LineChart, Line, BarChart, Bar, YAxis, ResponsiveContainer, Tooltip, XAxis, CartesianGrid } from "recharts";
import InteractiveDiagram from "./InteractiveDiagram";
import { getThemeConfig } from "./halftoneSamples";
import { HalftoneBackdrop } from "./components/HalftoneTheme";
import ThemeToggle from "./components/ThemeToggle";
import { CodeTypeAnimation } from "./components/ui/code-type-animation";
import { TiltCard } from "./components/ui/tilt-card";
import { AnimatedListItem } from "./components/magicui/AnimatedList";
import AnimatedCircularProgressBar from "./components/magicui/AnimatedCircularProgressBar";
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
    HEAD: "text-secondary bg-[var(--bg-subtle)] border-[var(--border-default)]",
    OPTIONS: "text-secondary bg-[var(--bg-subtle)] border-[var(--border-default)]",
  };
  return styles[method] || "text-secondary bg-[var(--bg-subtle)] border-[var(--border-default)]";
}

// ─── File Preview Modal ─────────────────────────────────────────────────────
function FilePreviewModal({ repoUrl, filePath, onClose }) {
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setContent("");

    async function fetchFile() {
      if (!repoUrl || !filePath) {
        if (active) {
          setError("Repository URL or file path is missing.");
          setLoading(false);
        }
        return;
      }
      try {
        const res = await axios.post(`${API_URL}/files/content`, { repo_url: repoUrl, file_path: filePath });
        if (!active) return;
        if (res.data?.error && !res.data?.content) {
          setError(res.data.error);
        } else {
          setContent(res.data?.content ?? "");
        }
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.detail || "Backend not reachable. Try again.");
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchFile();

    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      active = false;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [repoUrl, filePath, onClose]);

  const cleanRepo = (repoUrl || "").replace(/\.git$/, "").replace(/\/$/, "");
  const cleanFile = (filePath || "").replace(/\\/g, "/").replace(/^\/+/, "");
  const githubFileUrl = cleanRepo ? `${cleanRepo}/blob/HEAD/${cleanFile}` : null;

  const handleCopy = () => {
    if (!content) return;
    navigator.clipboard?.writeText(content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[200] bg-black/55 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[85vh] rounded-2xl overflow-hidden flex flex-col border border-[var(--border-default)]"
        style={{ background: "var(--modal-bg)", boxShadow: "var(--modal-shadow)" }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex justify-between items-center gap-3 px-5 py-3.5 border-b border-[var(--border-default)] bg-[var(--bg-subtle)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="material-symbols-outlined text-[var(--accent)] !text-lg flex-shrink-0">description</span>
            <span className="text-primary font-mono font-medium text-xs sm:text-sm truncate">{cleanFile}</span>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {content && (
              <button
                onClick={handleCopy}
                className="px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface-alt)] border border-[var(--border-default)] text-[10px] font-bold uppercase tracking-wider text-secondary hover:text-primary transition-colors cursor-pointer"
              >
                {copied ? "Copied" : "Copy"}
              </button>
            )}
            {githubFileUrl && (
              <a
                href={githubFileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface-alt)] border border-[var(--border-default)] text-[10px] font-bold uppercase tracking-wider text-secondary hover:text-[var(--accent)] transition-colors inline-flex items-center gap-1"
              >
                <span>GitHub</span>
                <span className="material-symbols-outlined !text-xs">open_in_new</span>
              </a>
            )}
            <button
              onClick={onClose}
              aria-label="Close file preview"
              className="w-7 h-7 rounded-lg bg-transparent hover:bg-[var(--bg-subtle)] border-none text-secondary hover:text-primary transition-colors cursor-pointer flex items-center justify-center"
            >
              <span className="material-symbols-outlined !text-lg">close</span>
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-5" style={{ background: "var(--modal-code-bg)" }}>
          {loading ? (
            <div className="text-secondary font-body text-sm flex items-center gap-2 py-8 justify-center">
              <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse" />
              Loading {cleanFile}...
            </div>
          ) : error ? (
            <div className="text-red-500 font-body text-sm bg-red-500/10 border border-red-500/20 rounded-xl p-4">
              {error}
            </div>
          ) : content === "" ? (
            <div className="text-tertiary font-body text-sm italic py-6 text-center">
              This file is empty.
            </div>
          ) : (
            <pre className="m-0 font-mono text-xs text-primary whitespace-pre-wrap break-words leading-relaxed">
              {content}
            </pre>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

// ─── Commit Graph ────────────────────────────────────────────────────────────
function CommitGraph({ commits, theme = "light" }) {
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

  const isDark = theme === "dark";
  const accent = isDark ? "#fb923c" : "#ea580c";
  const accentHover = isDark ? "#fdba74" : "#f97316";
  const tooltipBg = isDark ? "#141418" : "#ffffff";
  const tooltipBorder = isDark ? "rgba(255,255,255,0.12)" : "rgba(28,28,28,0.10)";
  const tooltipText = isDark ? "#f8fafc" : "#0f172a";
  const axisColor = isDark ? "#94a3b8" : "#64748b";
  const gridColor = isDark ? "rgba(255,255,255,0.06)" : "rgba(28,28,28,0.06)";

  return (
    <div className="h-[220px] w-full mt-2" style={{ transform: "translateZ(0)" }}>
      <ResponsiveContainer width="100%" height={220} minWidth={0}>
        <LineChart data={data} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={gridColor} strokeDasharray="3 3" />
          <XAxis dataKey="date" stroke={axisColor} fontSize={10} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis stroke={axisColor} fontSize={10} tickLine={false} axisLine={false} allowDecimals={false} />
          <Tooltip
            contentStyle={{ background: tooltipBg, border: `1px solid ${tooltipBorder}`, borderRadius: 12, color: tooltipText, fontSize: 12, boxShadow: isDark ? '0 8px 24px rgba(0,0,0,0.45)' : '0 8px 24px rgba(15,23,42,0.10)' }}
            itemStyle={{ color: accent }}
            formatter={(val) => [val, 'Commits']}
          />
          <Line
            type="monotone"
            dataKey="count"
            stroke={accent}
            strokeWidth={2.25}
            dot={{ r: 3, fill: accent, strokeWidth: 0 }}
            activeDot={{ r: 5.5, fill: accentHover }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─── File Types Graph ────────────────────────────────────────────────────────
function FileTypesGraph({ langs, theme = "light" }) {
  if (!langs || langs.length === 0) return null;

  const data = langs.map(([ext, count]) => ({ ext, count }));

  const isDark = theme === "dark";
  const accent = isDark ? "#fb923c" : "#ea580c";
  const tooltipBg = isDark ? "#141418" : "#ffffff";
  const tooltipBorder = isDark ? "rgba(255,255,255,0.12)" : "rgba(28,28,28,0.10)";
  const tooltipText = isDark ? "#f8fafc" : "#0f172a";
  const axisColor = isDark ? "#94a3b8" : "#64748b";
  const gridColor = isDark ? "rgba(255,255,255,0.06)" : "rgba(28,28,28,0.06)";
  const cursorFill = isDark ? "rgba(251,146,60,0.08)" : "rgba(234,88,12,0.06)";

  return (
    <div className="h-[220px] w-full mt-2" style={{ transform: "translateZ(0)" }}>
      <ResponsiveContainer width="100%" height={220} minWidth={0}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }} barSize={26}>
          <CartesianGrid vertical={false} stroke={gridColor} strokeDasharray="3 3" />
          <XAxis dataKey="ext" stroke={axisColor} fontSize={10} tickLine={false} axisLine={false} />
          <YAxis stroke={axisColor} fontSize={10} tickLine={false} axisLine={false} />
          <Tooltip
            contentStyle={{ background: tooltipBg, border: `1px solid ${tooltipBorder}`, borderRadius: 12, color: tooltipText, fontSize: 12, boxShadow: isDark ? '0 8px 24px rgba(0,0,0,0.45)' : '0 8px 24px rgba(15,23,42,0.10)' }}
            itemStyle={{ color: accent }}
            cursor={{ fill: cursorFill }}
          />
          <Bar dataKey="count" fill={accent} radius={[6, 6, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─── Landing Page ──────────────────────────────────────────────────────────
function LandingPage({ repoUrl, setRepoUrl, onAnalyze, loading, error, workspaceProps, theme, toggleTheme, backdropRef }) {
  const activeTheme = getThemeConfig(theme);
  const handleKey = (e) => { if (e.key === "Enter") onAnalyze(); };

  const glassSectionClass = "liquid-capsule text-primary";
  const subInkClass = "text-secondary";

  return (
    <div className="min-h-[100dvh] font-body antialiased selection:bg-[var(--accent)] selection:text-[var(--accent-fg)] relative overflow-x-hidden z-10">
      {/* Floating Theme Toggle + Sign-in Capsule (No Top Banner) */}
      <div className="fixed top-5 right-5 md:right-8 z-40 flex items-center gap-2.5">
        <ThemeToggle theme={theme} toggleTheme={toggleTheme} backdropRef={backdropRef} />
        <UserMenu />
      </div>

      {/* Hero Section (Centered over Dither Mountain Backdrop) */}
      <section className="relative min-h-[100dvh] flex px-5 md:px-12 lg:px-16 z-10 items-center justify-center py-16 md:py-20">
        <div className="w-full max-w-5xl mx-auto relative flex justify-center">
          <div className="flex flex-col w-full max-w-[720px] text-center items-center">
            <CodeTypeAnimation
              as="h1"
              text="RExplain"
              className="mb-4 leading-[0.92] tracking-tighter cursor-default font-semibold text-primary text-center"
              style={{
                fontSize: "clamp(3.75rem, 9.5vw, 7.25rem)",
              }}
            />

            <p
              className="font-headline font-bold max-w-xl mx-auto mb-8 leading-[1.14] tracking-tight animate-reveal-up text-primary text-center"
              style={{ fontSize: "clamp(1.35rem, 2.8vw, 2.25rem)", animationDelay: "0.14s" }}
            >
              Unfold any GitHub repository with{" "}
              <span className="font-serif-editorial italic font-normal text-[1.15em] underline underline-offset-8 text-primary decoration-[var(--accent-border)]">
                clarity
              </span>{" "}
              and{" "}
              <span
                className="font-serif-editorial italic font-normal text-[1.15em]"
                style={{ color: activeTheme.accent }}
              >
                intent.
              </span>
            </p>

            {/* Frosted Liquid-Glass Capsule Search Bar (no transform ancestor so backdrop-filter frosts cleanly) */}
            <div className="w-full max-w-xl relative">
              <div className="relative flex flex-col sm:flex-row items-center rounded-3xl sm:rounded-full p-2 sm:pl-6 gap-2 sm:gap-0 liquid-capsule">
                <div className="flex w-full items-center pl-2 sm:pl-0">
                  <span className="font-mono text-xs md:text-sm whitespace-nowrap hidden sm:inline text-secondary">
                    github.com/
                  </span>
                  <input
                    className="w-full bg-transparent border-none focus:outline-none focus:ring-0 font-mono text-sm md:text-base py-3 pl-1 text-primary placeholder:text-tertiary"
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
                  className="w-full sm:w-auto sm:ml-3 px-7 py-3 rounded-full font-headline font-bold text-[11px] uppercase tracking-[0.2em] hover:opacity-95 hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-90 flex-shrink-0 shadow-lg"
                  style={{
                    backgroundColor: activeTheme.ctaBg,
                    color: activeTheme.ctaText,
                  }}
                  onClick={() => onAnalyze()}
                  disabled={loading || !repoUrl.trim()}
                >
                  <span>Explain</span>
                  <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                </button>
              </div>

              {error && (
                <div className="mt-4 p-3.5 rounded-full text-red-500 text-sm font-body liquid-capsule border-red-500/35 text-center">
                  ⚠️ {error}
                </div>
              )}

              {workspaceProps?.repositories?.length > 0 && (
                <div className="mt-6 flex flex-col w-full items-center">
                  <span className="font-mono text-[10px] uppercase tracking-[0.22em] mb-2.5 text-secondary">
                    Recent Repositories
                  </span>
                  <div className="flex flex-wrap gap-2 justify-center">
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
                          className="px-3.5 py-1.5 rounded-full transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--accent-border)] text-xs font-medium flex items-center gap-1.5 liquid-capsule text-primary"
                        >
                          <span className="material-symbols-outlined text-[14px] opacity-75">history</span>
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

      {/* Floating Capsule Capabilities Section */}
      <section id="capabilities" className="w-full max-w-6xl mx-auto px-4 md:px-6 pb-12 relative z-10">
        <div className={`rounded-[2.75rem] md:rounded-[3.5rem] p-6 md:p-10 ${glassSectionClass}`}>
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4 pb-6 border-b border-[var(--border-default)]">
            <div>
              <span className="inline-block px-3 py-1 rounded-full font-mono text-[10px] uppercase tracking-[0.25em] mb-3 bg-[var(--bg-subtle)] text-secondary border border-[var(--border-default)]">
                01 / Capabilities
              </span>
              <h2 className="font-headline text-3xl md:text-4xl font-bold tracking-tight">
                From raw tree to living architecture
              </h2>
            </div>
            <p className={`text-sm max-w-sm font-light ${subInkClass}`}>
              Static scanning, framework detection, interactive tier diagrams, and grounded codebase Q&A.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <AnimatedListItem delay={0}>
              <TiltCard
                maxTilt={7}
                scale={1.025}
                glareColor={theme === "dark" ? "rgba(251, 146, 60, 0.16)" : "rgba(234, 88, 12, 0.13)"}
                className={`p-7 rounded-[2.25rem] h-auto md:h-64 group cursor-default ${glassSectionClass}`}
              >
                <div className="flex items-center justify-between">
                  <span className={`font-mono text-[10px] uppercase tracking-[0.24em] ${subInkClass}`}>
                    System Intelligence
                  </span>
                  <span className="material-symbols-outlined opacity-70 group-hover:opacity-100 group-hover:text-[var(--accent)] group-hover:scale-110 transition-all duration-300">
                    account_tree
                  </span>
                </div>
                <div className="mt-6 md:mt-0">
                  <h3 className="font-headline text-2xl font-bold leading-tight mb-2.5">
                    Instant Architecture Mapping
                  </h3>
                  <p className={`font-body text-sm leading-relaxed font-light ${subInkClass}`}>
                    Visualize the skeleton of your project. We parse modules, API routes, and dependencies into an interactive map.
                  </p>
                </div>
              </TiltCard>
            </AnimatedListItem>

            <AnimatedListItem delay={90}>
              <TiltCard
                maxTilt={7}
                scale={1.025}
                glareColor={theme === "dark" ? "rgba(251, 146, 60, 0.16)" : "rgba(234, 88, 12, 0.13)"}
                className={`p-7 rounded-[2.25rem] h-auto md:h-64 group cursor-default ${glassSectionClass}`}
              >
                <div className="flex items-center justify-between">
                  <span className={`font-mono text-[10px] uppercase tracking-[0.24em] ${subInkClass}`}>
                    Cognitive Parsing
                  </span>
                  <span className="material-symbols-outlined opacity-70 group-hover:opacity-100 group-hover:text-[var(--accent)] group-hover:scale-110 transition-all duration-300">
                    neurology
                  </span>
                </div>
                <div className="mt-6 md:mt-0">
                  <h3 className="font-headline text-2xl font-bold leading-tight mb-2.5">
                    Deep Semantics
                  </h3>
                  <p className={`font-body text-sm leading-relaxed font-light ${subInkClass}`}>
                    Beyond syntax. RExplain surfaces the engineering intent behind folder structures, entry points, and data flow.
                  </p>
                </div>
              </TiltCard>
            </AnimatedListItem>

            <AnimatedListItem delay={180}>
              <TiltCard
                maxTilt={7}
                scale={1.025}
                glareColor={theme === "dark" ? "rgba(251, 146, 60, 0.16)" : "rgba(234, 88, 12, 0.13)"}
                className={`p-7 rounded-[2.25rem] h-auto md:h-64 group cursor-default ${glassSectionClass}`}
              >
                <div className="flex items-center justify-between">
                  <span className={`font-mono text-[10px] uppercase tracking-[0.24em] ${subInkClass}`}>
                    Zero Config
                  </span>
                  <span className="material-symbols-outlined opacity-70 group-hover:opacity-100 group-hover:text-[var(--accent)] group-hover:scale-110 transition-all duration-300">
                    bolt
                  </span>
                </div>
                <div className="mt-6 md:mt-0">
                  <h3 className="font-headline text-2xl font-bold leading-tight mb-2.5">
                    Instant Access
                  </h3>
                  <p className={`font-body text-sm leading-relaxed font-light ${subInkClass}`}>
                    Paste any public GitHub URL and explore immediately. No local clone, no CLI setup, no indexing wait.
                  </p>
                </div>
              </TiltCard>
            </AnimatedListItem>
          </div>
        </div>
      </section>

      {/* Floating Capsule Workflows Section */}
      <section id="workflows" className="w-full max-w-6xl mx-auto px-4 md:px-6 pb-16 relative z-10">
        <div className={`rounded-[2.75rem] md:rounded-[3.5rem] p-6 md:p-10 ${glassSectionClass}`}>
          <div className="text-center mb-10">
            <span className="inline-block px-3.5 py-1 rounded-full font-mono text-[10px] uppercase tracking-[0.26em] mb-3 bg-[var(--bg-subtle)] text-secondary border border-[var(--border-default)]">
              02 / Workflows
            </span>
            <h2 className="font-headline text-3xl md:text-5xl font-extrabold tracking-tight mb-3">
              Built for every dev workflow
            </h2>
            <p className={`font-body text-base md:text-lg max-w-xl mx-auto font-light ${subInkClass}`}>
              One URL. Instant architectural clarity — no setup, no noise.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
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
              <TiltCard
                key={item.title}
                maxTilt={6}
                scale={1.022}
                glareColor={theme === "dark" ? "rgba(251, 146, 60, 0.15)" : "rgba(234, 88, 12, 0.12)"}
                className={`p-6 rounded-[2rem] group cursor-default ${glassSectionClass}`}
              >
                <div>
                  <div className="flex items-center gap-3.5 mb-3.5">
                    <div className="w-9 h-9 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] flex items-center justify-center flex-shrink-0 group-hover:bg-[var(--accent)] group-hover:text-[var(--accent-fg)] group-hover:border-transparent group-hover:scale-110 group-hover:-rotate-3 transition-all duration-300">
                      <span className="material-symbols-outlined !text-[18px]">{item.icon}</span>
                    </div>
                    <h3 className="font-headline text-base font-bold leading-snug">
                      {item.title}
                    </h3>
                  </div>
                  <p className={`font-body text-sm leading-relaxed font-light ${subInkClass}`}>
                    {item.desc}
                  </p>
                </div>
              </TiltCard>
            ))}
          </div>
        </div>
      </section>

      {/* Floating Capsule Footer */}
      <footer className="relative z-10 px-4 md:px-6 pb-14">
        <div className={`max-w-4xl mx-auto rounded-full px-7 py-4 flex flex-col sm:flex-row justify-between items-center gap-4 ${glassSectionClass}`}>
          <div className="flex items-center gap-5">
            <span className="text-base font-extrabold tracking-tight font-headline">RExplain</span>
            <a
              href="https://github.com/swaekaa/rexplain"
              target="_blank"
              rel="noopener noreferrer"
              className={`font-mono text-[10px] uppercase tracking-[0.2em] transition-colors flex items-center gap-1 ${subInkClass} hover:opacity-100`}
            >
              GitHub
              <span className="material-symbols-outlined !text-[12px]">open_in_new</span>
            </a>
          </div>
          <div className={`font-mono text-[10px] uppercase tracking-[0.2em] ${subInkClass}`}>
            © 2026 RExplain AI · Architectural Intelligence
          </div>
        </div>
      </footer>
    </div>
  );
}

// ─── Loading State ──────────────────────────────────────────────────────────
function LoadingState({ repoUrl, theme = "light", toggleTheme, backdropRef }) {
  const [waking, setWaking] = useState(false);
  const accentColor = theme === "dark" ? "#fb923c" : "#ea580c";
  const trackColor = theme === "dark" ? "rgba(251,146,60,0.16)" : "rgba(234,88,12,0.16)";

  useEffect(() => {
    const handleWaking = () => setWaking(true);
    window.addEventListener("backend-waking-up", handleWaking);
    return () => window.removeEventListener("backend-waking-up", handleWaking);
  }, []);

  const repoName = repoUrl ? repoUrl.split("/").slice(-2).join("/") : "repository";
  return (
    <div className="text-on-background font-body antialiased h-[100dvh] overflow-hidden flex flex-col bg-transparent relative z-10">
      {/* Floating Controls (No Top Banner) */}
      <div className="fixed top-4 left-5 z-50">
        <div className="liquid-capsule rounded-full px-3.5 py-2 flex items-center gap-2">
          <img src="/logo.png" alt="RExplain" className="h-5 w-5 rounded-full object-contain" />
          <span className="font-headline font-bold text-xs tracking-tight text-primary">RExplain</span>
        </div>
      </div>
      <div className="fixed top-4 right-5 z-50 flex items-center gap-2.5">
        <ThemeToggle theme={theme} toggleTheme={toggleTheme} backdropRef={backdropRef} />
        <UserMenu />
      </div>

      <main className="flex-1 flex flex-col items-center justify-center px-6 bg-transparent relative">
        <div className="w-full max-w-2xl flex flex-col items-center z-10">
          <div className="text-center space-y-8 mb-16">
            <div className="flex flex-col items-center">
              {/* Animated circular progress — replaces the spinning dot */}
              <div className="mb-8">
                <AnimatedCircularProgressBar
                  value={waking ? 45 : 72}
                  size={72}
                  stroke={5}
                  color={accentColor}
                  trackColor={trackColor}
                  label={waking ? "…" : undefined}
                  animate
                  duration={2000}
                />
              </div>

              <div className="space-y-4 md:space-y-6">
                <div className="inline-flex items-center gap-2 md:gap-3 justify-center">
                  <div className="w-6 md:w-8 h-[1px] animate-pulse" style={{ background: accentColor }}></div>
                  <span className="text-[8px] md:text-[9px] uppercase tracking-[0.4em] font-bold animate-pulse" style={{ color: accentColor }}>System Insight</span>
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
            <div className="absolute inset-0 w-1/3 h-full bg-[var(--accent)] animate-shimmer"></div>
          </div>

          <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="liquid-glass p-6 h-32 flex flex-col justify-between rounded-2xl group">
              <div className="flex justify-between items-start">
                <span className="text-[9px] font-bold uppercase tracking-widest text-secondary/60">Repository</span>
                <span className="material-symbols-outlined text-secondary/40 group-hover:text-[var(--accent)] transition-colors">folder</span>
              </div>
              <span className="text-2xl font-headline font-bold tracking-tight text-primary truncate">{repoName}</span>
            </div>
            <div className="liquid-glass p-6 h-32 flex flex-col justify-between rounded-2xl group">
              <div className="flex justify-between items-start">
                <span className="text-[9px] font-bold uppercase tracking-widest text-secondary/60">Source</span>
                <span className="material-symbols-outlined text-secondary/40 group-hover:text-[var(--accent)] transition-colors">cloud</span>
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
      className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent-border)] hover:text-[var(--accent)] transition-all cursor-pointer group"
    >
      <span className="material-symbols-outlined !text-[10px] text-primary group-hover:text-[var(--accent)] transition-colors">description</span>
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
          <div key={i} className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-breathing" style={{ animationDelay: `${i * 0.18}s` }} />
        ))}
        <span className="text-[10px] text-[var(--accent)] tracking-widest font-bold uppercase ml-1">Generating…</span>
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
  const streamAbortRef = useRef(null);

  // Messages come directly from workspaceProps — no local copy, no double-render.
  const messages = workspaceProps?.messages || [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [workspaceProps?.messages]);

  useEffect(() => () => streamAbortRef.current?.abort(), []);

  const handleResetChat = async () => {
    if (workspaceProps?.createThread && workspaceProps?.selectThread) {
      const thread = await workspaceProps.createThread(repoUrl);
      if (thread) workspaceProps.selectThread(thread);
    }
    setInput("");
    setAsking(false);
    if (streamAbortRef.current) streamAbortRef.current.abort();
  };

  const ask = async () => {
    const q = input.trim();
    if (!q || asking) return;

    // 1. Ensure a thread exists cleanly when authenticated, keeping optimistic UI snappy
    let rawThreadId = workspaceProps?.currentThreadId;
    if (!rawThreadId && workspaceProps?.ensureThread) {
      const words = q.split(/\s+/).slice(0, 6).join(" ");
      const autoTitle = words.length > 3 ? words : "New Conversation";
      rawThreadId = await workspaceProps.ensureThread(repoUrl, autoTitle);
    }

    const stillActive = (tid) => {
      if (!tid && !workspaceProps?.currentThreadId) return true;
      if (workspaceProps?.isThreadActive) return workspaceProps.isThreadActive(tid);
      return tid === workspaceProps?.currentThreadId;
    };

    // Add user message + streaming assistant placeholder immediately
    const userMsgId = Date.now();
    workspaceProps?.addOptimisticMessage?.("user", q, userMsgId);
    setInput("");
    setAsking(true);

    const placeholderId = userMsgId + 1;
    workspaceProps?.addOptimisticMessage?.("assistant", "", placeholderId);
    workspaceProps?.updateMessage?.(placeholderId, { sources: [], confidence: "medium", _streaming: true });

    // 2. Resolve any optimistic "temp-..." thread ID to its persisted UUID before calling LLM
    let activeThreadId = rawThreadId;
    if (activeThreadId && workspaceProps?.resolveThreadId) {
      const resolvedId = await workspaceProps.resolveThreadId(activeThreadId);
      if (resolvedId) activeThreadId = resolvedId;
    }

    const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};

    // Helper: persist Q&A pair to PostgreSQL before unlocking follow-up submits
    const persistTurn = async (answerText, sources = [], confidence = "medium") => {
      let syncId = activeThreadId;
      if (!syncId && workspaceProps?.currentThreadId) {
        syncId = workspaceProps.resolveThreadId
          ? await workspaceProps.resolveThreadId(workspaceProps.currentThreadId)
          : workspaceProps.currentThreadId;
      }
      if (syncId && !String(syncId).startsWith("temp-") && token) {
        try {
          await axios.post(`${API_URL}/threads/${syncId}/sync`, {
            user_content: q,
            assistant_content: answerText,
            sources,
            confidence,
          }, { headers: authHeaders });
          if (workspaceProps?.refreshThreads) workspaceProps.refreshThreads(true);
        } catch (err) {
          console.error("Sync error:", err);
        }
      }
    };

    const resolve = async (text, sources = [], confidence = "medium") => {
      if (!stillActive(activeThreadId)) return;
      workspaceProps?.updateMessage?.(placeholderId, { text, sources, confidence, _streaming: false, _settled: false });
      await persistTurn(text, sources, confidence);
      setAsking(false);
    };

    const resolveError = (text) => {
      if (!stillActive(activeThreadId)) return;
      workspaceProps?.updateMessage?.(placeholderId, { role: "error", text, _streaming: false });
      setAsking(false);
    };

    const parseAnswerText = (rawText) => {
      let finalText = rawText;
      try {
        const cleaned = rawText.trim().replace(/^```(?:json)?\s*/m, "").replace(/```\s*$/m, "").trim();
        const parsed = JSON.parse(cleaned);
        if (parsed && typeof parsed.answer === "string" && parsed.answer.trim()) {
          finalText = parsed.answer.trim();
        }
      } catch (_) {
        const m = rawText.match(/"answer"\s*:\s*"((?:[^"\\]|\\.)*)"/s);
        if (m) finalText = m[1].replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
      }
      return finalText;
    };

    const validThreadParam = activeThreadId && !String(activeThreadId).startsWith("temp-") ? activeThreadId : null;

    // 3. Try fetch-based SSE streaming first (passes Authorization header + thread_id cleanly)
    if (typeof fetch !== "undefined" && typeof ReadableStream !== "undefined" && ragReady) {
      let accText = "";
      let accSources = [];
      let accConfidence = "medium";
      let receivedDone = false;

      if (streamAbortRef.current) streamAbortRef.current.abort();
      const controller = new AbortController();
      streamAbortRef.current = controller;

      const streamParams = new URLSearchParams({ repo_url: repoUrl, question: q });
      if (validThreadParam) streamParams.set("thread_id", validThreadParam);
      const streamUrl = `${API_URL}/chat/stream?${streamParams.toString()}`;

      try {
        const resp = await fetch(streamUrl, {
          method: "GET",
          headers: authHeaders,
          signal: controller.signal,
        });
        if (!resp.ok || !resp.body) {
          throw new Error(`Stream HTTP ${resp.status}`);
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (!stillActive(activeThreadId)) {
            controller.abort();
            return;
          }

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split(/\r?\n\r?\n/);
          buffer = events.pop() || "";

          for (const evt of events) {
            for (const line of evt.split(/\r?\n/)) {
              if (!line.startsWith("data:")) continue;
              const data = line.startsWith("data: ") ? line.slice(6) : line.slice(5);

              if (data === "[DONE]") {
                receivedDone = true;
                const finalText = parseAnswerText(accText);
                workspaceProps?.updateMessage?.(placeholderId, { text: finalText, _streaming: false, _settled: false });
                await persistTurn(finalText, accSources, accConfidence);
                setAsking(false);
                return;
              }
              if (data.startsWith("[META] ")) {
                try {
                  const meta = JSON.parse(data.slice(7));
                  accSources = meta.sources || [];
                  accConfidence = meta.confidence || "medium";
                  workspaceProps?.updateMessage?.(placeholderId, { sources: accSources, confidence: accConfidence });
                } catch (_) { }
                continue;
              }
              accText += data.replace(/\\n/g, "\n");
              workspaceProps?.updateMessage?.(placeholderId, { text: accText });
            }
          }
        }

        if (!receivedDone && accText) {
          const finalText = parseAnswerText(accText);
          await resolve(finalText, accSources, accConfidence);
          return;
        }
        if (receivedDone) return;
      } catch (streamErr) {
        if (streamErr?.name === "AbortError") return;
        if (accText) {
          await resolve(parseAnswerText(accText), accSources, accConfidence);
          return;
        }
        // Fall through to blocking POST /chat/ below
      }
    }

    // 4. Blocking POST fallback (passes Authorization header + thread_id cleanly)
    try {
      const payload = { repo_url: repoUrl, question: q };
      if (validThreadParam) payload.thread_id = validThreadParam;
      const res = await axios.post(`${API_URL}/chat/`, payload, { headers: authHeaders });
      await resolve(res.data.answer, res.data.sources || [], res.data.confidence || "medium");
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
      {/* Snow Right Rail Sub-header */}
      <div className="h-12 px-4 flex items-center justify-between border-b border-[var(--snow-border)] flex-shrink-0 relative z-20">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
          <span className="font-headline font-semibold text-xs text-primary">Assistant Core</span>
        </div>
        <button
          onClick={handleResetChat}
          title="New Thread"
          className="px-2 py-1 rounded-lg text-secondary hover:text-primary hover:bg-[var(--snow-row-hover)] transition-colors flex items-center gap-1 text-[11px] font-medium"
        >
          <span className="material-symbols-outlined !text-[15px]">add</span>
          <span>New</span>
        </button>
      </div>

      {(workspaceProps?.loadingMessages || workspaceProps?.isRepoSwitching) && (
        <div className="w-full h-[2px] bg-transparent relative overflow-hidden flex-shrink-0 z-30 -mb-[2px]">
          <div className="absolute top-0 bottom-0 left-0 w-1/3 bg-[var(--accent)] animate-shimmer" />
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 scroll-hide">
        {!workspaceProps?.loadingMessages && messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-3 py-10 text-center">
            <div className="w-10 h-10 rounded-xl snow-card flex items-center justify-center">
              <span className="material-symbols-outlined text-xl text-[var(--accent)]">forum</span>
            </div>
            <p className="text-xs text-secondary max-w-[210px] font-body leading-relaxed">
              Ask about files, functions, frameworks, API routes, or architecture.
            </p>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={msg._id ?? i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {msg.role === "user" && (
              <div
                className="px-3.5 py-2.5 rounded-2xl rounded-br-sm max-w-[88%] border border-[var(--snow-border)] text-primary font-body text-[13px] leading-relaxed"
                style={{ background: "var(--snow-card-tint-1)" }}
              >
                {msg.text}
              </div>
            )}
            {msg.role === "assistant" && (
              <div
                className="px-3.5 py-3 rounded-2xl rounded-tl-sm max-w-[92%] border text-primary font-body text-[13px] leading-relaxed"
                style={{ background: "var(--snow-card)", borderColor: "var(--snow-border)" }}
              >
                <AssistantBubble msg={msg} isLatest={i === latestAssistantIdx} />
              </div>
            )}
            {msg.role === "error" && (
              <div className="p-3.5 rounded-xl max-w-[90%] bg-red-500/10 border border-red-500/20 text-red-500 font-body text-xs leading-relaxed">
                ⚠️ {msg.text}
              </div>
            )}
          </div>
        ))}

        <div ref={bottomRef} />
      </div>

      <div className="p-3.5 border-t border-[var(--snow-border)] flex-shrink-0 pb-[env(safe-area-inset-bottom,14px)] relative z-20">
        <div className="relative flex items-end gap-2 snow-card p-1.5 pl-3">
          <textarea
            rows={1}
            className="w-full bg-transparent border-none text-[13px] py-1.5 focus:outline-none focus:ring-0 placeholder:text-tertiary text-primary font-body resize-none overflow-hidden min-h-[34px] max-h-[110px]"
            placeholder="Ask about architecture..."
            value={input}
            onChange={e => {
              setInput(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 110)}px`;
            }}
            onKeyDown={handleKey}
            disabled={asking}
          />
          <button
            className="w-8 h-8 flex-shrink-0 bg-[var(--accent)] text-[var(--accent-fg)] rounded-xl flex items-center justify-center hover:opacity-90 transition-all disabled:opacity-40 active:scale-95"
            onClick={ask}
            disabled={asking || !input.trim()}
            aria-label="Send message"
          >
            <span className="material-symbols-outlined !text-[16px]">arrow_upward</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Analysis View — Snow UI Kit 3-Column Dashboard ───────────────────────────

function AnalysisView({ result, repoUrl, onReset, workspaceProps, analyze, setRepoUrl, theme = "light", toggleTheme, backdropRef }) {
  const { isAuthenticated } = useAuth();
  const {
    repositories, threads, currentThreadId, loadingThreads,
    selectRepo, selectThread, createThread, renameThread, deleteThread, currentRepoUrl
  } = workspaceProps || {};
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [chatPanelOpen, setChatPanelOpen] = useState(true);

  const fw = result.framework_detection || {};
  const scan = result.scan_results || {};
  const langs = Object.entries(scan.languages || {}).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const commits = result.metadata?.commits || [];
  const repoName = repoUrl.replace("https://github.com/", "").replace("http://github.com/", "");
  const [ownerName, shortRepoName] = repoName.includes("/") ? repoName.split("/") : ["github", repoName];

  const [splitPct, setSplitPct] = useState(66);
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
      setSplitPct(Math.min(78, Math.max(48, pct)));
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

  useEffect(() => { if (!isMobile) setChatOpen(false); }, [isMobile]);

  const kpiCards = [
    {
      label: "Files Scanned",
      value: (scan.total_files || 0).toLocaleString(),
      sub: `${langs.length} filetypes`,
      icon: "folder_copy",
      bg: "var(--snow-card-tint-1)",
    },
    {
      label: "Backend",
      value: fw.backend_framework || "None",
      sub: `${result.api_routes?.length || 0} API routes`,
      icon: "terminal",
      bg: "var(--snow-card)",
    },
    {
      label: "Frontend",
      value: fw.frontend_framework || "None",
      sub: `${result.entry_points?.length || 0} entry points`,
      icon: "web_asset",
      bg: "var(--snow-card-tint-2)",
    },
    {
      label: "Database",
      value: fw.database || "None",
      sub: `${commits.length} recent commits`,
      icon: "database",
      bg: "var(--snow-card)",
    },
  ];

  return (
    <div className="font-body antialiased h-[100dvh] overflow-hidden flex flex-row bg-transparent relative z-10">
      {/* Left Column: Snow Navigation Sidebar (authenticated desktop) */}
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
          onReset={onReset}
          threads={threads || []}
          repositories={repositories || []}
          loadingThreads={loadingThreads || false}
          isRepoSwitching={workspaceProps?.isRepoSwitching || false}
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed(c => !c)}
        />
      )}

      {/* Right Shell: Top Header Bar + Analytics & Assistant Split */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {/* Snow Top Utility Header Bar */}
        <header className="h-14 flex-shrink-0 snow-rail border-b border-[var(--snow-border)] px-4 md:px-6 flex items-center justify-between gap-3 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            {(!isAuthenticated || isMobile) && (
              <button
                onClick={onReset}
                className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-[var(--snow-row-hover)] transition-colors flex-shrink-0"
                title="Back to RExplain home"
              >
                <img src="/logo.png" alt="RExplain" className="h-5 w-5 rounded-md object-contain" />
                <span className="font-headline font-semibold text-xs text-primary hidden sm:inline">RExplain</span>
              </button>
            )}

            {/* Snow Breadcrumb */}
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
              <span className="text-tertiary hidden sm:inline">Repositories</span>
              <span className="text-tertiary hidden sm:inline">/</span>
              <span className="text-tertiary truncate hidden md:inline">{ownerName}</span>
              <span className="text-tertiary hidden md:inline">/</span>
              <span className="font-semibold text-primary truncate">{shortRepoName}</span>
              <span className="ml-1.5 px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-mono text-[10px] font-semibold flex-shrink-0">
                {result._elapsed || "~5"}s
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={onReset}
              className="snow-card hover:bg-[var(--snow-row-hover)] px-3 py-1.5 rounded-xl flex items-center gap-1.5 text-xs font-medium text-primary transition-colors cursor-pointer"
              title="Start a new analysis"
            >
              <span className="material-symbols-outlined text-[var(--accent)] !text-[15px]">add_circle</span>
              <span className="hidden sm:inline">New Analysis</span>
            </button>
            <ThemeToggle theme={theme} toggleTheme={toggleTheme} backdropRef={backdropRef} />
            <UserMenu />
            {!isMobile && (
              <button
                onClick={() => setChatPanelOpen(o => !o)}
                className="w-9 h-9 rounded-xl snow-card hover:bg-[var(--snow-row-hover)] flex items-center justify-center text-secondary hover:text-primary transition-colors"
                title={chatPanelOpen ? "Hide Assistant panel" : "Show Assistant panel"}
                aria-label="Toggle Assistant panel"
              >
                <span className="material-symbols-outlined !text-[18px]">dock_to_right</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Workspace Split */}
        <div ref={containerRef} className="flex flex-row flex-1 overflow-hidden min-h-0">
          {/* Center Analytics Dashboard */}
          <main
            style={isMobile || !chatPanelOpen
              ? { width: '100%', flex: '1 1 0', overflowY: 'auto' }
              : { flex: `0 0 ${splitPct}%`, width: `${splitPct}%`, overflowY: 'auto' }}
            className="scroll-hide"
          >
            <div className="w-full max-w-[1200px] mx-auto px-4 md:px-6 py-6 pb-24">
              {/* Overview Heading */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                <div>
                  <h1 className="text-2xl md:text-3xl font-headline font-bold tracking-tight text-primary break-all">
                    {repoName}
                  </h1>
                  <p className="text-xs text-secondary mt-0.5">
                    Architectural overview and structural dependency intelligence
                  </p>
                </div>
                <a
                  href={repoUrl.startsWith('http') ? repoUrl : `https://github.com/${repoUrl}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl snow-card snow-card-interactive text-xs font-medium text-primary w-fit"
                >
                  <span>View on GitHub</span>
                  <span className="material-symbols-outlined !text-[14px] text-[var(--accent)]">open_in_new</span>
                </a>
              </div>

              {/* Row 1: Snow 4-Column KPI Stat Cards */}
              <section className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
                {kpiCards.map((card) => (
                  <div
                    key={card.label}
                    className="rounded-2xl p-5 border border-[var(--snow-border)] backdrop-blur-lg flex flex-col justify-between min-h-[112px] transition-transform hover:-translate-y-0.5"
                    style={{ background: card.bg }}
                  >
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="text-xs font-medium text-secondary">{card.label}</span>
                      <span className="material-symbols-outlined !text-[16px] text-tertiary">{card.icon}</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xl md:text-2xl font-headline font-bold tracking-tight text-primary truncate">
                        {card.value}
                      </span>
                    </div>
                    <span className="text-[11px] text-tertiary font-mono mt-1.5 truncate">
                      {card.sub}
                    </span>
                  </div>
                ))}
              </section>

              {/* Row 2: Snow 2-Column Charts Split */}
              <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 mb-6">
                {/* Commit Activity (7 cols) */}
                <div className="xl:col-span-7 snow-card p-5">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-sm font-headline font-semibold text-primary">Commit Activity</h2>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--snow-row-active)] text-[10px] font-mono text-secondary">
                        {commits.length} recent
                      </span>
                    </div>
                  </div>
                  {commits && commits.length > 0 ? (
                    <CommitGraph commits={commits} theme={theme} />
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-2 h-[220px] opacity-55">
                      <span className="material-symbols-outlined text-2xl text-secondary">commit</span>
                      <p className="text-secondary font-body text-xs">Re-analyze to load commit history</p>
                    </div>
                  )}
                </div>

                {/* File Distribution (5 cols) */}
                <div className="xl:col-span-5 snow-card p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h2 className="text-sm font-headline font-semibold text-primary">File Distribution</h2>
                      <span className="text-[11px] font-mono text-tertiary">Top extensions</span>
                    </div>
                    {langs.length > 0 ? (
                      <FileTypesGraph langs={langs} theme={theme} />
                    ) : (
                      <div className="flex items-center justify-center h-[220px] text-xs text-tertiary">
                        No language breakdown
                      </div>
                    )}
                  </div>
                  {langs.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-[var(--snow-border)]">
                      {langs.map(([ext, count]) => (
                        <span
                          key={ext}
                          className="px-2.5 py-0.5 rounded-md bg-[var(--snow-row-active)] text-secondary text-[10px] font-mono"
                        >
                          {ext} · {count}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              {/* Row 3: Interactive System Diagram Card */}
              <section className="snow-card p-5 mb-6">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <div>
                    <h2 className="text-sm font-headline font-semibold text-primary">System Architecture</h2>
                    <p className="text-[11px] text-tertiary">Click nodes or files to inspect source code</p>
                  </div>
                  <div className="flex items-center gap-1 bg-[var(--snow-row-active)] border border-[var(--snow-border)] rounded-xl p-1 flex-shrink-0">
                    <button
                      onClick={() => setDiagramView("interactive")}
                      className={`px-3 py-1 rounded-lg text-[11px] font-medium transition-all ${diagramView === "interactive"
                          ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                          : "text-secondary hover:text-primary"
                        }`}
                    >
                      Interactive
                    </button>
                    <button
                      onClick={() => setDiagramView("static")}
                      className={`px-3 py-1 rounded-lg text-[11px] font-medium transition-all ${diagramView === "static"
                          ? "bg-[var(--bg-surface)] text-primary shadow-sm"
                          : "text-secondary hover:text-primary"
                        }`}
                    >
                      Classic
                    </button>
                  </div>
                </div>

                {diagramView === "interactive" ? (
                  <div className="rounded-xl overflow-hidden border border-[var(--snow-border)]">
                    <InteractiveDiagram
                      graphData={result.interactive_graph}
                      fallbackData={result}
                      onFileClick={(filePath) => setPreviewFile(filePath)}
                      theme={theme}
                    />
                  </div>
                ) : (
                  <div className="rounded-xl overflow-x-auto scroll-hide border border-[var(--diagram-border)] p-6" style={{ background: 'var(--diagram-bg)' }}>
                    <div className="min-w-max md:min-w-0 flex items-center justify-center">
                      {result.diagram ? (
                        <img src={result.diagram} alt="Architecture Diagram" className="max-w-none md:max-w-full h-auto object-contain rounded" style={{ display: 'block' }} />
                      ) : (
                        <div className="flex flex-col items-center gap-2 py-12 opacity-50">
                          <span className="material-symbols-outlined text-3xl text-secondary">schema</span>
                          <p className="text-secondary font-body text-xs">No system diagram available</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* Row 4: AI Interpretation + Folder Roles + Entry Points */}
              <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 mb-6">
                <div className="xl:col-span-7 snow-card p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-sm font-headline font-semibold text-primary">AI Interpretation</h2>
                      <span className="text-[10px] font-mono text-tertiary uppercase tracking-wider">Static + Semantic</span>
                    </div>
                    <p className="text-[13px] font-body leading-relaxed text-secondary mb-4">
                      {result.ai_explanation}
                    </p>
                    {result.folder_explanations && Object.keys(result.folder_explanations).length > 0 && (
                      <div className="space-y-2 pt-3 border-t border-[var(--snow-border)]">
                        {Object.entries(result.folder_explanations).slice(0, 5).map(([folder, desc]) => {
                          const [label] = desc.split(" — ");
                          return (
                            <div key={folder} className="flex items-start gap-2.5 text-xs">
                              <code className="px-2 py-0.5 rounded-md bg-[var(--snow-row-active)] text-primary font-mono text-[11px] flex-shrink-0">
                                /{folder}
                              </code>
                              <span className="text-secondary leading-relaxed">{label}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  {result.entry_points?.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-[var(--snow-border)]">
                      <div className="text-[11px] font-medium text-tertiary mb-2">Entry Points</div>
                      <div className="flex flex-wrap gap-1.5">
                        {result.entry_points.map(ep => (
                          <button
                            key={ep}
                            onClick={() => setPreviewFile(ep)}
                            className="px-2.5 py-1 rounded-lg bg-[var(--snow-row-active)] hover:bg-[var(--accent-soft)] text-primary hover:text-[var(--accent)] text-xs font-mono flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <span className="material-symbols-outlined !text-[14px] text-[var(--accent)]">play_circle</span>
                            <span className="truncate max-w-[200px]">{ep}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* API Routes Snow List (5 cols) */}
                <div className="xl:col-span-5 snow-card p-5 flex flex-col">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-headline font-semibold text-primary">API Surface</h2>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--snow-row-active)] text-[10px] font-mono text-secondary">
                      {result.api_routes?.length || 0} routes
                    </span>
                  </div>
                  {result.api_routes?.length > 0 ? (
                    <div className="divide-y divide-[var(--snow-border)] overflow-y-auto max-h-[290px] scroll-hide">
                      {result.api_routes.slice(0, 12).map((route, i) => {
                        const [method, ...rest] = route.split(" ");
                        const cls = methodBg(method);
                        return (
                          <div key={i} className="py-2.5 flex items-center gap-2.5">
                            <span className={`flex-shrink-0 text-[9px] font-headline font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${cls} min-w-[46px] text-center`}>
                              {method}
                            </span>
                            <code className="text-xs text-primary font-mono truncate">{rest.join(" ")}</code>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center py-10 text-center opacity-55">
                      <span className="material-symbols-outlined text-2xl text-tertiary mb-1">api</span>
                      <p className="text-xs text-secondary">No HTTP endpoints detected</p>
                    </div>
                  )}
                </div>
              </section>

              {/* Row 5: Core Entry Points — Snow Data Table */}
              {result.important_files?.length > 0 && (
                <section className="snow-card overflow-hidden mb-6">
                  <div className="px-5 py-4 border-b border-[var(--snow-border)] flex items-center justify-between">
                    <h2 className="text-sm font-headline font-semibold text-primary">Core Entry Points</h2>
                    <span className="text-[11px] font-mono text-tertiary">Click any row to view source</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--snow-border)] text-[11px] font-medium text-tertiary">
                          <th className="py-2.5 px-5 font-medium">File</th>
                          <th className="py-2.5 px-4 font-medium">Path</th>
                          <th className="py-2.5 px-4 font-medium hidden sm:table-cell">Type</th>
                          <th className="py-2.5 px-5 text-right font-medium">Inspect</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--snow-border)] text-xs">
                        {result.important_files.slice(0, 8).map((file, i) => {
                          const name = file.split("/").pop();
                          const ext = name.includes(".") ? `.${name.split(".").pop()}` : "config";
                          const icon = name.includes("Dockerfile") ? "deployed_code" : file.startsWith(".github") ? "hub" : name.endsWith(".json") ? "data_object" : name.endsWith(".py") ? "terminal" : "description";
                          return (
                            <tr
                              key={i}
                              onClick={() => setPreviewFile(file)}
                              className="group hover:bg-[var(--snow-row-hover)] transition-colors cursor-pointer"
                            >
                              <td className="py-3 px-5">
                                <div className="flex items-center gap-2.5">
                                  <span className="material-symbols-outlined !text-[16px] text-tertiary group-hover:text-[var(--accent)] transition-colors">
                                    {icon}
                                  </span>
                                  <span className="font-medium text-primary truncate max-w-[180px]">{name}</span>
                                </div>
                              </td>
                              <td className="py-3 px-4 font-mono text-[11px] text-secondary truncate max-w-[260px]">
                                {file}
                              </td>
                              <td className="py-3 px-4 hidden sm:table-cell">
                                <span className="px-2 py-0.5 rounded-md bg-[var(--snow-row-active)] text-secondary font-mono text-[10px]">
                                  {ext}
                                </span>
                              </td>
                              <td className="py-3 px-5 text-right">
                                <span className="material-symbols-outlined !text-[15px] text-tertiary group-hover:text-[var(--accent)] transition-colors">
                                  arrow_forward
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {previewFile && <FilePreviewModal repoUrl={currentRepoUrl || repoUrl} filePath={previewFile} onClose={() => setPreviewFile(null)} />}

              {/* Row 6: README Documentation */}
              {result.readme && (
                <section className="snow-card p-5 md:p-7 mb-6 overflow-x-auto">
                  <div className="flex items-center justify-between mb-4 pb-3 border-b border-[var(--snow-border)]">
                    <h2 className="text-sm font-headline font-semibold text-primary">README · Documentation</h2>
                  </div>
                  <div className="readme-prose max-w-none text-sm">
                    <ReactMarkdown>{result.readme}</ReactMarkdown>
                  </div>
                </section>
              )}

              {/* Footer */}
              <footer className="pt-4 text-center">
                <p className="text-[11px] text-tertiary">© 2026 · RExplain Architectural Intelligence</p>
              </footer>
            </div>
          </main>

          {/* Resizable Divider */}
          {!isMobile && chatPanelOpen && (
            <div
              onMouseDown={onDividerDown}
              className="w-1.5 flex-shrink-0 cursor-col-resize flex items-center justify-center z-10 transition-colors hover:bg-[var(--snow-row-hover)]"
            >
              <div className="w-0.5 h-10 rounded-full bg-[var(--snow-border)] pointer-events-none" />
            </div>
          )}

          {/* Right Column: Snow Assistant Inspector Rail */}
          {!isMobile && chatPanelOpen && (
            <aside
              className="snow-rail border-l border-[var(--snow-border)]"
              style={{ flex: `0 0 ${100 - splitPct}%`, width: `${100 - splitPct}%`, minWidth: 280, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
            >
              <ChatSidebar repoUrl={result.repo_url || repoUrl} ragReady={result.rag_ready} workspaceProps={workspaceProps} />
            </aside>
          )}
        </div>
      </div>

      {/* Mobile: Floating Chat Button */}
      {isMobile && (
        <>
          <button
            onClick={() => setChatOpen(true)}
            className="fixed bottom-6 right-6 z-50 w-14 h-14 rounded-full bg-[var(--accent)] shadow-xl flex items-center justify-center active:scale-95 transition-transform"
            aria-label="Open AI Chat"
          >
            <span className="material-symbols-outlined text-[var(--accent-fg)] !text-2xl">auto_awesome</span>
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
            className="fixed left-0 right-0 bottom-0 z-50 flex flex-col backdrop-blur-2xl border-t border-[var(--snow-border)] rounded-t-2xl shadow-[0_-8px_40px_rgba(0,0,0,0.18)] transition-transform duration-300 ease-out"
            style={{
              height: '85dvh',
              background: "var(--modal-bg)",
              transform: chatOpen ? 'translateY(0)' : 'translateY(105%)',
            }}
          >
            {/* Drawer handle + header */}
            <div className="flex items-center justify-between px-5 pt-4 pb-3 flex-shrink-0 border-b border-[var(--snow-border)]">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[var(--accent-soft)] flex items-center justify-center">
                  <span className="material-symbols-outlined text-[var(--accent)] !text-base">auto_awesome</span>
                </div>
                <span className="font-headline text-xs font-semibold text-primary">Assistant Core</span>
              </div>
              <button
                onClick={() => setChatOpen(false)}
                className="w-8 h-8 rounded-lg bg-[var(--snow-row-hover)] flex items-center justify-center hover:bg-[var(--snow-row-active)] transition-colors active:scale-95"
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
    </div>
  );
}

// ─── App Root ───────────────────────────────────────────────────────────────
export default function App() {
  const { token, isAuthenticated, authError, clearAuthError } = useAuth();
  const workspace = useWorkspace();
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("rexplain-theme") || "light";
    } catch {
      return "light";
    }
  });
  const backdropRef = useRef(null);

  const toggleTheme = useCallback((next) => {
    setTheme((prev) => {
      const resolved = typeof next === "string" ? next : prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("rexplain-theme", resolved);
      } catch (_) {}
      document.documentElement.dataset.theme = resolved;
      return resolved;
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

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
      const res = await axios.post(`${API_URL}/analyze/`, {
        repo_url: urlToAnalyze.trim(),
        ...(targetThreadId ? { thread_id: targetThreadId } : {}),
      }, {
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
      <HalftoneBackdrop ref={backdropRef} theme={theme} subtle={Boolean(loading || result)} />
      {authError && (
        <div
          className="fixed top-16 right-4 md:right-6 z-[150] max-w-sm rounded-2xl px-4 py-3 border border-red-500/35 backdrop-blur-xl shadow-2xl flex items-start gap-3"
          style={{ background: "var(--modal-bg)" }}
        >
          <span className="material-symbols-outlined text-red-500 !text-base mt-0.5">error</span>
          <p className="text-xs text-red-500 leading-relaxed flex-1 m-0">{authError}</p>
          <button
            onClick={clearAuthError}
            aria-label="Dismiss auth error"
            className="text-secondary hover:text-primary bg-transparent border-none cursor-pointer p-0"
          >
            <span className="material-symbols-outlined !text-sm">close</span>
          </button>
        </div>
      )}
      {loading ? (
        <LoadingState repoUrl={repoUrl} theme={theme} toggleTheme={toggleTheme} backdropRef={backdropRef} />
      ) : result ? (
        <AnalysisView
          result={result}
          repoUrl={repoUrl}
          onReset={reset}
          workspaceProps={enhancedWorkspace}
          analyze={analyze}
          setRepoUrl={setRepoUrl}
          theme={theme}
          toggleTheme={toggleTheme}
          backdropRef={backdropRef}
        />
      ) : (
        <LandingPage
          repoUrl={repoUrl}
          setRepoUrl={setRepoUrl}
          onAnalyze={analyze}
          loading={loading}
          error={error}
          workspaceProps={enhancedWorkspace}
          theme={theme}
          toggleTheme={toggleTheme}
          backdropRef={backdropRef}
        />
      )}
    </>
  );
}