import { useCallback, useRef, useState } from "react";

/**
 * TiltCard
 * --------
 * Interactive 3D perspective card that tilts smoothly toward the cursor,
 * renders a soft radial spotlight sheen, and springs back cleanly on leave.
 */
export function TiltCard({
  children,
  className = "",
  maxTilt = 7,
  scale = 1.022,
  glareColor = "rgba(234, 88, 12, 0.14)",
  style = {},
}) {
  const cardRef = useRef(null);
  const rafRef = useRef(null);
  const [hovered, setHovered] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50 });

  const handleMouseMove = useCallback(
    (e) => {
      const el = cardRef.current;
      if (!el) return;

      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      const clientX = e.clientX;
      const clientY = e.clientY;

      rafRef.current = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        const py = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));

        const ry = (px - 0.5) * maxTilt * 2;
        const rx = (0.5 - py) * maxTilt * 2;

        setTilt({
          rx,
          ry,
          gx: px * 100,
          gy: py * 100,
        });
      });
    },
    [maxTilt]
  );

  const handleMouseEnter = useCallback(() => {
    setHovered(true);
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setHovered(false);
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 });
  }, []);

  return (
    <div
      ref={cardRef}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`relative overflow-hidden ${className}`}
      style={{
        transform: hovered
          ? `perspective(900px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) scale3d(${scale}, ${scale}, ${scale})`
          : "perspective(900px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)",
        transition: hovered
          ? "transform 110ms cubic-bezier(0.22, 1, 0.36, 1), border-color 240ms ease, background 240ms ease, box-shadow 240ms ease"
          : "transform 560ms cubic-bezier(0.22, 1, 0.36, 1), border-color 320ms ease, background 320ms ease, box-shadow 320ms ease",
        transformStyle: "preserve-3d",
        willChange: "transform",
        ...style,
      }}
    >
      {/* Dynamic cursor-following spotlight sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          opacity: hovered ? 1 : 0,
          background: `radial-gradient(320px circle at ${tilt.gx}% ${tilt.gy}%, ${glareColor}, transparent 72%)`,
          transition: "opacity 300ms ease",
        }}
      />
      <div className="relative z-10 h-full flex flex-col justify-between">
        {children}
      </div>
    </div>
  );
}
