import { COBALT_BUST_THEME } from "../halftoneSamples";

/**
 * HalftoneBackdrop
 * ----------------
 * Fixed full-viewport Cobalt Bust halftone canvas.
 * On LandingPage, renders full-bleed with a subtle directional scrim.
 * On LoadingState & AnalysisView (`subtle`), softens with blur so floating
 * translucent glass sections remain crisp while the cobalt glow shines through.
 */
export function HalftoneBackdrop({ subtle = false }) {
  const imgStyle = {
    objectPosition: COBALT_BUST_THEME.objectPos,
    filter: subtle
      ? "blur(22px) brightness(0.40) saturate(0.90)"
      : "brightness(0.76) saturate(0.84)",
    transform: subtle ? "scale(1.06)" : "none",
  };

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
      style={{ backgroundColor: COBALT_BUST_THEME.rippleBg }}
    >
      <img
        src={COBALT_BUST_THEME.src}
        alt=""
        style={imgStyle}
        className="w-full h-full object-cover transition-all duration-500"
      />
      <div
        className="absolute inset-0 transition-all duration-500"
        style={{
          background: subtle
            ? "rgba(5, 10, 32, 0.38)"
            : "linear-gradient(135deg, rgba(5,12,42,0.48) 0%, rgba(5,12,42,0.28) 55%, rgba(5,12,42,0.46) 100%)",
        }}
      />
    </div>
  );
}
