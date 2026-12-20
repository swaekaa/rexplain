/**
 * ThemeToggle.jsx
 * ---------------
 * Animated sun/moon toggle with an expanding circular clip-path reveal
 * spreading smoothly from the button across the viewport.
 */
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

function SunIcon({ size = 17 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" />
      <line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" />
      <line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </svg>
  );
}

function MoonIcon({ size = 17 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

export default function ThemeToggle({ theme, toggleTheme, backdropRef, className = "" }) {
  const [mounted, setMounted] = useState(false);
  const btnRef = useRef(null);
  const pending = useRef(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) return <div style={{ width: 38, height: 38, flexShrink: 0 }} />;

  const isDark = theme === "dark";

  const handleClick = () => {
    if (pending.current) return;
    const nextTheme = isDark ? "light" : "dark";
    const btn = btnRef.current;
    let x = window.innerWidth - 48;
    let y = 36;
    if (btn) {
      const r = btn.getBoundingClientRect();
      x = r.left + r.width / 2;
      y = r.top + r.height / 2;
    }
    const maxR =
      Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      ) + 24;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    if (
      !prefersReducedMotion &&
      typeof document !== "undefined" &&
      typeof document.startViewTransition === "function"
    ) {
      pending.current = true;
      document.documentElement.classList.add("theme-transitioning");
      const transition = document.startViewTransition(() => {
        flushSync(() => {
          document.documentElement.dataset.theme = nextTheme;
          toggleTheme(nextTheme);
        });
      });

      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${maxR}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 680,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              pseudoElement: "::view-transition-new(root)",
            }
          );
        })
        .catch(() => {});

      transition.finished.finally(() => {
        document.documentElement.classList.remove("theme-transitioning");
        pending.current = false;
      });
      return;
    }

    if (!prefersReducedMotion && backdropRef?.current?.startTransition) {
      pending.current = true;
      backdropRef.current.startTransition(x, y, nextTheme, () => {
        toggleTheme(nextTheme);
        pending.current = false;
      });
    } else {
      toggleTheme(nextTheme);
    }
  };

  return (
    <button
      ref={btnRef}
      id="theme-toggle"
      type="button"
      onClick={handleClick}
      title={isDark ? "Switch to Light theme" : "Switch to Dark theme"}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      aria-pressed={isDark}
      className={`liquid-capsule relative w-9 h-9 rounded-full flex items-center justify-center cursor-pointer hover:scale-[1.06] active:scale-95 transition-all flex-shrink-0 text-primary ${className}`}
    >
      {/* Sun — visible in dark mode */}
      <span
        style={{
          position: "absolute",
          display: "flex",
          opacity: isDark ? 1 : 0,
          transform: isDark ? "rotate(0deg) scale(1)" : "rotate(-90deg) scale(0.45)",
          transition: "opacity 0.42s ease, transform 0.52s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        <SunIcon size={16} />
      </span>

      {/* Moon — visible in light mode */}
      <span
        style={{
          position: "absolute",
          display: "flex",
          opacity: isDark ? 0 : 1,
          transform: isDark ? "rotate(90deg) scale(0.45)" : "rotate(0deg) scale(1)",
          transition: "opacity 0.42s ease, transform 0.52s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        <MoonIcon size={16} />
      </span>
    </button>
  );
}
