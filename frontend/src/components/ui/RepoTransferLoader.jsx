import { useEffect, useState } from "react";

const FLYING_PACKETS = [
  { label: ".py", delay: "0s", variant: "a" },
  { label: ".jsx", delay: "-0.7s", variant: "b" },
  { label: ".md", delay: "-1.4s", variant: "a" },
  { label: ".sql", delay: "-2.1s", variant: "b" },
];

const STAGES = [
  { threshold: 18, label: "Fetching repository tree & metadata…" },
  { threshold: 42, label: "Scanning source files & extensions…" },
  { threshold: 66, label: "Mapping API routes & dependencies…" },
  { threshold: 84, label: "Synthesizing interactive architecture graph…" },
  { threshold: 100, label: "Indexing semantic embeddings & summary…" },
];

export default function RepoTransferLoader({ repoName = "repository", waking = false }) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [progress, setProgress] = useState(6);

  useEffect(() => {
    const start = performance.now();
    let frameId = 0;

    const tick = (now) => {
      const elapsed = now - start;
      setElapsedMs(elapsed);

      setProgress((prev) => {
        if (waking) {
          // Hold steadily between 24% and 38% while Render cold start wakes
          const target = 24 + Math.min(14, (elapsed / 45000) * 14);
          return Math.max(prev, Math.min(38, target));
        }
        // Smooth asymptotic curve approaching 94% until response returns
        const secs = elapsed / 1000;
        const target = 6 + 88 * (1 - Math.exp(-secs / 6.2));
        return Math.min(94, Math.max(prev, target));
      });

      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [waking]);

  const elapsedSec = elapsedMs / 1000;
  const pct = Math.round(progress);
  const etaSec = waking
    ? Math.max(5, Math.round(50 - elapsedSec))
    : Math.max(1, Math.round((100 - progress) * 0.14));
  const filesTransferred = Math.max(1, Math.floor(elapsedSec * (waking ? 1.5 : 14)));
  const currentStage = waking
    ? "Waking Render backend instance (cold start)…"
    : (STAGES.find((s) => progress < s.threshold) || STAGES[STAGES.length - 1]).label;

  return (
    <div className="w-full max-w-2xl snow-card p-6 md:p-8 shadow-xl relative overflow-hidden">
      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-7">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse shadow-[0_0_8px_var(--accent)]" />
          <span className="font-mono text-[10px] uppercase tracking-[0.22em] font-semibold text-secondary">
            {waking ? "System Wakeup" : "Downloading Repository"}
          </span>
        </div>
        <span className="px-3 py-1 rounded-full bg-[var(--snow-row-active)] border border-[var(--snow-border)] font-mono text-[11px] font-medium text-primary truncate max-w-[260px]">
          {repoName}
        </span>
      </div>

      {/* Among Us Style Transfer Stage: GitHub -> Flying File Packets -> RExplain */}
      <div className="relative flex items-center justify-between gap-3 md:gap-4 mb-7 py-2">
        {/* Left GitHub Source */}
        <div className="relative z-10 flex flex-col items-center gap-1.5 flex-shrink-0">
          <div className="w-16 h-16 md:w-[72px] md:h-[72px] rounded-2xl snow-card border-[var(--snow-border-strong)] flex items-center justify-center relative shadow-sm">
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
              className="w-8 h-8 text-primary/90"
            >
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
              />
            </svg>
            <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-[var(--bg-surface)] border border-[var(--snow-border-strong)] flex items-center justify-center">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            </span>
          </div>
          <span className="font-mono text-[10px] text-tertiary">GitHub</span>
        </div>

        {/* Center Flight Track & Flying Document Packets */}
        <div
          className="flex-1 relative h-20 overflow-hidden flex items-center"
          style={{
            containerType: "inline-size",
            maskImage: "linear-gradient(90deg, transparent 0%, #000 10%, #000 90%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(90deg, transparent 0%, #000 10%, #000 90%, transparent 100%)",
          }}
        >
          {/* Flowing dashed transfer rail */}
          <div
            className="w-full h-[2px] opacity-35"
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, var(--accent) 0px, var(--accent) 6px, transparent 6px, transparent 14px)",
              backgroundSize: "28px 2px",
              animation: `transferRailFlow ${waking ? "1.6s" : "0.9s"} linear infinite`,
            }}
          />

          {/* Smooth continuous flying files */}
          {FLYING_PACKETS.map((pkt, idx) => (
            <div
              key={idx}
              className="transfer-packet"
              style={{
                animationName: pkt.variant === "a" ? "filePacketFlyA" : "filePacketFlyB",
                animationDuration: waking ? "4.0s" : "2.8s",
                animationDelay: pkt.delay,
                animationTimingFunction: "linear",
                animationIterationCount: "infinite",
              }}
            >
              {/* Motion speed lines trailing behind file */}
              <div className="flex flex-col gap-1 mr-1 opacity-55">
                <span className="block w-3 h-[1.5px] rounded-full bg-[var(--accent)]" />
                <span className="block w-2 h-[1.5px] rounded-full bg-[var(--accent)] ml-1" />
              </div>

              {/* Stylized File Card */}
              <div className="w-9 h-11 rounded-lg border border-[var(--accent-border)] bg-[var(--bg-surface)] shadow-md flex flex-col justify-between p-1.5 relative overflow-hidden">
                <div className="space-y-1">
                  <span className="block w-4 h-[2px] rounded-full bg-[var(--text-tertiary)] opacity-45" />
                  <span className="block w-5 h-[2px] rounded-full bg-[var(--text-tertiary)] opacity-30" />
                  <span className="block w-3 h-[2px] rounded-full bg-[var(--text-tertiary)] opacity-30" />
                </div>
                <span className="font-mono text-[8px] font-bold text-[var(--accent)] leading-none">
                  {pkt.label}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Right Destination RExplain Core */}
        <div className="relative z-10 flex flex-col items-center gap-1.5 flex-shrink-0">
          <div
            className="w-16 h-16 md:w-[72px] md:h-[72px] rounded-2xl border border-[var(--accent-border)] flex items-center justify-center relative shadow-md"
            style={{
              background: "var(--snow-card-tint-1)",
              animation: "receiverPulse 2.4s ease-in-out infinite",
            }}
          >
            <img src="/logo.svg" alt="RExplain" className="w-10 h-10 rounded-full object-contain drop-shadow-sm" />
          </div>
          <span className="font-mono text-[10px] text-secondary font-medium">RExplain</span>
        </div>
      </div>

      {/* Classic Segmented Progress Bar */}
      <div className="mb-3.5">
        <div className="h-4 w-full rounded-full border border-[var(--snow-border-strong)] bg-[var(--bg-subtle)] p-[3px] relative overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--accent)] relative overflow-hidden"
            style={{
              width: `${progress.toFixed(2)}%`,
              boxShadow: "0 0 14px var(--accent-soft)",
            }}
          >
            {/* Subtle segmented blocks + shimmer */}
            <div
              className="absolute inset-0 opacity-25"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(90deg, transparent 0px, transparent 14px, rgba(0,0,0,0.28) 14px, rgba(0,0,0,0.28) 17px)",
              }}
            />
            <div className="absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent animate-shimmer" />
          </div>
        </div>
      </div>

      {/* Bottom Live Metrics Row (Among Us style telemetry) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 font-mono text-xs">
        <span className="text-secondary truncate">{currentStage}</span>
        <div className="flex items-center gap-3 flex-shrink-0 text-[11px]">
          <span className="text-tertiary">
            Est. Time: <strong className="text-primary font-semibold tabular-nums">{etaSec}s</strong>
          </span>
          <span className="text-[var(--snow-border-strong)]">|</span>
          <span className="text-tertiary">
            Files: <strong className="text-primary font-semibold tabular-nums">{filesTransferred}</strong>
          </span>
          <span className="text-[var(--snow-border-strong)]">|</span>
          <span className="font-bold text-[var(--accent)] tabular-nums">{pct}%</span>
        </div>
      </div>
    </div>
  );
}
