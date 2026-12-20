import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { THEME_CONFIGS, getThemeConfig } from "../halftoneSamples";

/**
 * HalftoneBackdrop
 * ----------------
 * Fixed full-viewport dither backdrop supporting Light and Dark themes
 * with an expanding circular clip-path ripple reveal originating from the
 * theme toggle button.
 */
export const HalftoneBackdrop = forwardRef(function HalftoneBackdrop(
  { theme = "light", subtle = false },
  ref
) {
  const activeTheme = getThemeConfig(theme);
  const rippleLayerRef = useRef(null);
  const animRef = useRef(null);
  const [incomingTheme, setIncomingTheme] = useState(null);

  // Preload & decode both theme backgrounds so transitions never stall on paint
  useEffect(() => {
    Object.values(THEME_CONFIGS).forEach((t) => {
      const img = new Image();
      img.src = t.src;
      img.decode?.().catch(() => {});
    });
  }, []);

  useImperativeHandle(ref, () => ({
    startTransition(x, y, nextThemeId, onCommit) {
      const el = rippleLayerRef.current;
      const nextTheme = getThemeConfig(nextThemeId);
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

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          el.style.display = "block";
          el.style.backgroundColor = nextTheme.rippleBg;

          const anim = el.animate(
            [
              { clipPath: `circle(0px at ${x}px ${y}px)` },
              { clipPath: `circle(${maxR}px at ${x}px ${y}px)` },
            ],
            {
              duration: 680,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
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
      });
    },
  }));

  const imgStyle = (themeObj) => {
    const isDark = themeObj.id === "dark";
    return {
      objectPosition: themeObj.objectPos || "65% center",
      filter: subtle
        ? isDark
          ? "blur(18px) brightness(0.45) saturate(0.9)"
          : "blur(18px) opacity(0.32) saturate(0.95)"
        : "none",
      transform: subtle ? "scale(1.06) translateZ(0)" : "translateZ(0)",
      transition: "filter 500ms cubic-bezier(0.22, 1, 0.36, 1), transform 500ms cubic-bezier(0.22, 1, 0.36, 1)",
      willChange: "transform, filter",
    };
  };

  return (
    <>
      {/* Active Theme Layer */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
        style={{ backgroundColor: activeTheme.rippleBg }}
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
            background: subtle ? activeTheme.subtleScrim : activeTheme.scrim,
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
                  ? incomingTheme.subtleScrim
                  : incomingTheme.scrim,
              }}
            />
          </>
        )}
      </div>
    </>
  );
});
