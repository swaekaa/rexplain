import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { HALFTONE_THEMES } from "../halftoneSamples";

/**
 * HalftoneBackdrop
 * ----------------
 * Fixed full-viewport halftone canvas with circular clip-path ripple reveal
 * (matching the original ThemeTransitionOverlay animation) when switching
 * between the 5 finalized classical halftone themes (01, 03, 08, 09, 10).
 */
export const HalftoneBackdrop = forwardRef(function HalftoneBackdrop(
  { activeTheme, subtle = false },
  ref
) {
  const rippleLayerRef = useRef(null);
  const animRef = useRef(null);
  const [incomingTheme, setIncomingTheme] = useState(null);

  // Preload all 5 theme images so circular transitions have zero flash/delay
  useEffect(() => {
    HALFTONE_THEMES.forEach((t) => {
      const img = new Image();
      img.src = t.src;
    });
  }, []);

  useImperativeHandle(ref, () => ({
    startTransition(x, y, nextTheme, onCommit) {
      const el = rippleLayerRef.current;
      if (!el || !nextTheme) {
        onCommit?.();
        return;
      }

      if (animRef.current) {
        animRef.current.cancel();
        animRef.current = null;
      }

      const maxR =
        Math.hypot(
          Math.max(x, window.innerWidth - x),
          Math.max(y, window.innerHeight - y)
        ) + 24;

      setIncomingTheme(nextTheme);

      // Wait one frame for incomingTheme to mount before starting clip-path ripple
      requestAnimationFrame(() => {
        el.style.display = "block";
        el.style.backgroundColor = nextTheme.rippleBg || "#09090b";

        const anim = el.animate(
          [
            { clipPath: `circle(0px at ${x}px ${y}px)` },
            { clipPath: `circle(${maxR}px at ${x}px ${y}px)` },
          ],
          {
            duration: 540,
            easing: "cubic-bezier(0.4, 0, 0.2, 1)",
            fill: "forwards",
          }
        );

        animRef.current = anim;

        anim.onfinish = () => {
          onCommit?.();
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              el.style.display = "none";
              setIncomingTheme(null);
              try {
                anim.cancel();
              } catch (_) {}
              animRef.current = null;
            });
          });
        };
      });
    },
  }));

  const imgStyle = (themeObj) => ({
    objectPosition: themeObj.objectPos || "center center",
    filter: subtle ? "blur(20px) brightness(0.28) saturate(0.85)" : "none",
    transform: subtle ? "scale(1.06)" : "none",
  });

  return (
    <>
      {/* Base Active Theme Layer */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
        style={{ backgroundColor: activeTheme.rippleBg || "#09090b" }}
      >
        <img
          src={activeTheme.src}
          alt=""
          style={imgStyle(activeTheme)}
          className="w-full h-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background: subtle
              ? "rgba(9, 9, 12, 0.52)"
              : activeTheme.scrim,
          }}
        />
      </div>

      {/* Circular Ripple Incoming Theme Layer */}
      <div
        ref={rippleLayerRef}
        aria-hidden="true"
        className="fixed inset-0 z-[1] pointer-events-none overflow-hidden"
        style={{
          display: "none",
          willChange: "clip-path",
        }}
      >
        {incomingTheme && (
          <>
            <img
              src={incomingTheme.src}
              alt=""
              style={imgStyle(incomingTheme)}
              className="w-full h-full object-cover"
            />
            <div
              className="absolute inset-0"
              style={{
                background: subtle
                  ? "rgba(9, 9, 12, 0.52)"
                  : incomingTheme.scrim,
              }}
            />
          </>
        )}
      </div>
    </>
  );
});

/**
 * HalftoneThemeSwitcher
 * ---------------------
 * Frosted liquid-glass floating capsule allowing the user to switch across
 * the 5 finalized themes (01, 03, 08, 09, 10) with an expanding circular
 * reveal originating from the clicked swatch.
 */
export function HalftoneThemeSwitcher({ activeTheme, onSelectTheme, backdropRef }) {
  const pendingRef = useRef(false);

  const handleSelect = (theme, e) => {
    if (pendingRef.current || theme.id === activeTheme.id) return;

    const btn = e.currentTarget;
    let x = window.innerWidth / 2;
    let y = 40;
    if (btn) {
      const r = btn.getBoundingClientRect();
      x = r.left + r.width / 2;
      y = r.top + r.height / 2;
    }

    if (backdropRef?.current) {
      pendingRef.current = true;
      backdropRef.current.startTransition(x, y, theme, () => {
        onSelectTheme(theme.id);
        pendingRef.current = false;
      });
    } else {
      onSelectTheme(theme.id);
    }
  };

  return (
    <div
      className="liquid-capsule inline-flex items-center gap-1.5 rounded-full p-1.5 pl-3"
      role="group"
      aria-label="Select visual theme"
    >
      <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-200/85 pr-1">
        {activeTheme.name}
      </span>
      <div className="flex items-center gap-1.5">
        {HALFTONE_THEMES.map((theme) => {
          const isActive = theme.id === activeTheme.id;
          return (
            <button
              key={theme.id}
              type="button"
              onClick={(e) => handleSelect(theme, e)}
              title={`${theme.name} (${theme.palette})`}
              aria-label={`Switch to ${theme.name} theme`}
              aria-pressed={isActive}
              className={`relative w-6 h-6 rounded-full transition-all duration-200 focus:outline-none ${
                isActive
                  ? "scale-110 ring-2 ring-white shadow-[0_0_12px_rgba(255,255,255,0.45)]"
                  : "opacity-75 hover:opacity-100 hover:scale-110 ring-1 ring-white/30"
              }`}
              style={{
                background: `linear-gradient(135deg, ${theme.swatchA} 52%, ${theme.swatchB} 52%)`,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
