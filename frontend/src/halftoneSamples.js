export const THEME_CONFIGS = {
  light: {
    id: "light",
    name: "Minimal Light",
    src: "/halftones/dither-light.png",
    ink: "dark",
    accent: "#ea580c",
    ctaBg: "#ea580c",
    ctaText: "#ffffff",
    rippleBg: "#ffffff",
    scrim:
      "linear-gradient(90deg, rgba(255,255,255,0.72) 0%, rgba(255,255,255,0.28) 48%, rgba(255,255,255,0.04) 100%)",
    subtleScrim: "rgba(255, 255, 255, 0.72)",
    objectPos: "65% center",
  },
  dark: {
    id: "dark",
    name: "Obsidian Dark",
    src: "/halftones/dither-dark.png",
    ink: "light",
    accent: "#fb923c",
    ctaBg: "#fb923c",
    ctaText: "#09090b",
    rippleBg: "#08080c",
    scrim:
      "linear-gradient(90deg, rgba(8,8,12,0.72) 0%, rgba(8,8,12,0.28) 48%, rgba(8,8,12,0.04) 100%)",
    subtleScrim: "rgba(8, 8, 12, 0.68)",
    objectPos: "65% center",
  },
};

export function getThemeConfig(theme) {
  return theme === "dark" ? THEME_CONFIGS.dark : THEME_CONFIGS.light;
}
