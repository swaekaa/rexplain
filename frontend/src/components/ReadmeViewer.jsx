import { useEffect, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import mermaid from "mermaid";

/**
 * Parse GitHub owner/repo from full URL or shorthand.
 */
function parseRepoOwnerName(repoUrl = "") {
  const cleaned = repoUrl
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");
  const parts = cleaned.split("/").filter(Boolean);
  return {
    owner: parts[0] || "",
    repo: parts[1] || "",
  };
}

/**
 * Resolve relative image/GIF paths & GitHub blob URLs to raw.githubusercontent.com.
 */
function resolveGitHubAssetUrl(rawSrc, repoUrl, branch = "HEAD") {
  if (!rawSrc || typeof rawSrc !== "string") return "";
  const trimmed = rawSrc.trim();
  if (/^(data:|blob:)/i.test(trimmed)) return trimmed;

  // Convert github.com/owner/repo/blob/<branch>/<path> or /raw/ -> raw.githubusercontent.com
  const blobMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/([^/]+)\/(.+)$/i
  );
  if (blobMatch) {
    const [, own, rep, br, path] = blobMatch;
    return `https://raw.githubusercontent.com/${own}/${rep}/${br}/${path.replace(/^\/+/, "")}`;
  }

  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  if (trimmed.startsWith("#")) return trimmed;

  const { owner, repo } = parseRepoOwnerName(repoUrl);
  if (!owner || !repo) return trimmed;

  const cleanPath = trimmed.replace(/^(\.\/)+/, "").replace(/^\/+/, "");
  return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${cleanPath}`;
}

/**
 * Resolve relative links inside README to GitHub web URLs.
 */
function resolveGitHubLinkUrl(rawHref, repoUrl, branch = "HEAD") {
  if (!rawHref || typeof rawHref !== "string") return "#";
  const trimmed = rawHref.trim();
  if (/^(https?:\/\/|mailto:|#|\/\/)/i.test(trimmed)) return trimmed;

  const { owner, repo } = parseRepoOwnerName(repoUrl);
  if (!owner || !repo) return trimmed;

  const cleanPath = trimmed.replace(/^(\.\/)+/, "").replace(/^\/+/, "");
  return `https://github.com/${owner}/${repo}/blob/${branch}/${cleanPath}`;
}

function isBadgeImage(src = "", alt = "", width, height) {
  const lower = src.toLowerCase();
  if (
    lower.includes("shields.io") ||
    lower.includes("badgen.net") ||
    lower.includes("badge.svg") ||
    lower.includes("actions/workflows") ||
    lower.includes("codecov.io") ||
    lower.includes("coveralls.io") ||
    lower.includes("visitor-badge")
  ) {
    return true;
  }
  if (height && Number(height) <= 36) return true;
  if (width && Number(width) <= 36 && !lower.endsWith(".gif")) return true;
  return false;
}

const SANITIZE_SCHEMA = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames || []),
    "details",
    "summary",
    "kbd",
    "picture",
    "source",
    "video",
    "sub",
    "sup",
    "mark",
    "ins",
  ],
  attributes: {
    ...defaultSchema.attributes,
    "*": [...(defaultSchema.attributes?.["*"] || []), "align", "className"],
    img: ["src", "alt", "title", "width", "height", "align", "loading"],
    source: ["src", "srcSet", "media", "type"],
    video: ["src", "poster", "width", "height", "controls", "muted", "playsInline", "loop"],
    td: ["align", "colSpan", "rowSpan", "valign"],
    th: ["align", "colSpan", "rowSpan", "valign"],
    code: ["className"],
  },
};

function MermaidBlock({ code, theme = "light" }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [svg, setSvg] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError(false);

    const renderChart = async () => {
      try {
        const isDark = theme === "dark";
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: isDark ? "dark" : "default",
          themeVariables: isDark
            ? {
                primaryColor: "#1f1f29",
                primaryTextColor: "#f8fafc",
                primaryBorderColor: "#fb923c",
                lineColor: "#94a3b8",
                secondaryColor: "#14141c",
                tertiaryColor: "#181822",
                fontFamily: "Inter, Manrope, sans-serif",
              }
            : {
                primaryColor: "#fff7ed",
                primaryTextColor: "#0f172a",
                primaryBorderColor: "#ea580c",
                lineColor: "#64748b",
                secondaryColor: "#f8fafc",
                tertiaryColor: "#f1f5f9",
                fontFamily: "Inter, Manrope, sans-serif",
              },
        });

        const { svg: rendered } = await mermaid.render(`mmd_${uid}_${theme}`, code);
        if (!cancelled) setSvg(rendered);
      } catch {
        if (!cancelled) setError(true);
      }
    };

    renderChart();
    return () => {
      cancelled = true;
    };
  }, [code, theme, uid]);

  if (error) {
    return (
      <pre className="readme-code-block">
        <code>{code}</code>
      </pre>
    );
  }

  return (
    <div className="my-4 rounded-xl border border-[var(--snow-border)] bg-[var(--diagram-bg)] p-4 overflow-x-auto">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] font-mono uppercase tracking-wider text-tertiary flex items-center gap-1.5">
          <span className="material-symbols-outlined !text-[13px] text-[var(--accent)]">schema</span>
          Mermaid Diagram
        </span>
      </div>
      {svg ? (
        <div
          className="flex justify-center min-w-fit [&_svg]:max-w-full [&_svg]:h-auto"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div className="py-6 text-center text-xs text-tertiary">Rendering diagram…</div>
      )}
    </div>
  );
}

function ImageLightbox({ src, alt, onClose }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[220] bg-black/75 backdrop-blur-md flex items-center justify-center p-4 sm:p-8 cursor-zoom-out"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative max-w-5xl max-h-[88vh] rounded-2xl overflow-hidden border border-[var(--snow-border)] bg-[var(--modal-bg)] shadow-2xl p-2"
      >
        <button
          onClick={onClose}
          aria-label="Close image preview"
          className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-black/60 text-white hover:bg-black/80 flex items-center justify-center cursor-pointer"
        >
          <span className="material-symbols-outlined !text-[18px]">close</span>
        </button>
        <img
          src={src}
          alt={alt || "README media"}
          className="max-w-full max-h-[82vh] object-contain rounded-xl block"
        />
      </div>
    </div>,
    document.body
  );
}

function CodeBlockWithCopy({ children, className }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    const text =
      typeof children === "string"
        ? children
        : Array.isArray(children)
        ? children.join("")
        : String(children ?? "");
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="relative group my-3">
      <button
        type="button"
        onClick={handleCopy}
        className="opacity-0 group-hover:opacity-100 transition-opacity absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-[var(--snow-card)] border border-[var(--snow-border)] text-[10px] font-mono text-secondary hover:text-primary cursor-pointer z-10"
      >
        {copied ? "Copied" : "Copy"}
      </button>
      <pre className={className}>
        <code>{children}</code>
      </pre>
    </div>
  );
}

export default function ReadmeViewer({
  content,
  repoUrl,
  defaultBranch = "HEAD",
  commitSha = "",
  theme = "light",
}) {
  const [viewMode, setViewMode] = useState("rendered");
  const [zoomedImage, setZoomedImage] = useState(null);
  // Pin raw media URLs to commit SHA when known so CDN caches update immediately after push
  const assetRef = commitSha && commitSha !== "unknown" ? commitSha : defaultBranch;

  const components = useMemo(
    () => ({
      img({ src, alt, width, height, ...rest }) {
        const resolved = resolveGitHubAssetUrl(src, repoUrl, assetRef);
        const badge = isBadgeImage(resolved, alt, width, height);

        if (badge) {
          return (
            <img
              src={resolved}
              alt={alt || ""}
              width={width}
              height={height}
              loading="lazy"
              className="inline-block align-middle mr-1.5 my-0.5 max-h-7 w-auto rounded-sm"
              {...rest}
            />
          );
        }

        return (
          <img
            src={resolved}
            alt={alt || "README image"}
            width={width}
            height={height}
            loading="lazy"
            onClick={() => setZoomedImage({ src: resolved, alt })}
            title="Click to enlarge"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
            className="inline-block max-w-full h-auto rounded-xl border border-[var(--snow-border)] my-2.5 cursor-zoom-in transition-transform hover:scale-[1.005]"
            {...rest}
          />
        );
      },

      a({ href, children, ...rest }) {
        const resolvedHref = resolveGitHubLinkUrl(href, repoUrl, defaultBranch);
        // Bare GitHub video attachment links -> embed compact player + fallback link
        if (
          typeof href === "string" &&
          /^https:\/\/github\.com\/user-attachments\/assets\//i.test(href) &&
          typeof children === "string" &&
          children.trim() === href.trim()
        ) {
          return (
            <span className="block my-3">
              <video
                src={href}
                controls
                muted
                playsInline
                preload="metadata"
                className="w-full max-h-[420px] rounded-xl border border-[var(--snow-border)] bg-black/20"
              />
            </span>
          );
        }

        return (
          <a
            href={resolvedHref}
            target={resolvedHref.startsWith("#") ? undefined : "_blank"}
            rel={resolvedHref.startsWith("#") ? undefined : "noopener noreferrer"}
            {...rest}
          >
            {children}
          </a>
        );
      },

      code({ className, children, node, ...rest }) {
        const match = /language-([^\s]+)/.exec(className || "");
        const lang = match?.[1]?.toLowerCase();
        const raw = String(children ?? "").replace(/\n$/, "");
        const isBlock = Boolean(match) || raw.includes("\n");

        if (lang === "mermaid") {
          return <MermaidBlock code={raw} theme={theme} />;
        }

        if (isBlock) {
          return <CodeBlockWithCopy className={className}>{raw}</CodeBlockWithCopy>;
        }

        return (
          <code className={className} {...rest}>
            {children}
          </code>
        );
      },

      pre({ children }) {
        // CodeBlockWithCopy & MermaidBlock already render their own wrapper
        return <>{children}</>;
      },

      table({ children }) {
        return (
          <div className="my-4 w-full overflow-x-auto rounded-xl border border-[var(--snow-border)]">
            <table>{children}</table>
          </div>
        );
      },
    }),
    [repoUrl, defaultBranch, assetRef, theme]
  );

  if (!content) return null;

  return (
    <section className="snow-card p-5 md:p-7 mb-6">
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--snow-border)]">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined !text-[16px] text-[var(--accent)]">menu_book</span>
          <h2 className="text-sm font-headline font-semibold text-primary">
            README · Documentation
          </h2>
        </div>

        <div className="flex items-center gap-1 bg-[var(--snow-row-active)] border border-[var(--snow-border)] rounded-xl p-1">
          <button
            type="button"
            onClick={() => setViewMode("rendered")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
              viewMode === "rendered"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-secondary hover:text-primary"
            }`}
          >
            Preview
          </button>
          <button
            type="button"
            onClick={() => setViewMode("raw")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
              viewMode === "raw"
                ? "bg-[var(--bg-surface)] text-primary shadow-sm"
                : "text-secondary hover:text-primary"
            }`}
          >
            Raw
          </button>
        </div>
      </div>

      {viewMode === "raw" ? (
        <pre className="m-0 p-4 rounded-xl border border-[var(--snow-border)] bg-[var(--prose-pre-bg)] font-mono text-xs text-primary whitespace-pre-wrap break-words overflow-x-auto leading-relaxed">
          {content}
        </pre>
      ) : (
        <div className="readme-prose max-w-none text-sm overflow-x-hidden">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeRaw, [rehypeSanitize, SANITIZE_SCHEMA]]}
            components={components}
          >
            {content}
          </ReactMarkdown>
        </div>
      )}

      {zoomedImage && (
        <ImageLightbox
          src={zoomedImage.src}
          alt={zoomedImage.alt}
          onClose={() => setZoomedImage(null)}
        />
      )}
    </section>
  );
}
