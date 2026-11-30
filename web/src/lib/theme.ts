export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";
export type AccentPreset = "cobalt" | "emerald" | "graphite";
export type DensityPreset = "compact" | "comfortable" | "spacious";
export type RadiusPreset = "sharp" | "default" | "soft";
export type TypeScalePreset = "sm" | "md" | "lg";

export interface DesignSystemPrefs {
  accent: AccentPreset;
  density: DensityPreset;
  radius: RadiusPreset;
  typeScale: TypeScalePreset;
}

const STORAGE_KEY = "vg-theme";
const DESIGN_STORAGE_KEY = "vg-design-prefs";

export const DEFAULT_DESIGN_PREFS: DesignSystemPrefs = {
  accent: "cobalt",
  density: "comfortable",
  radius: "default",
  typeScale: "md",
};

export function getThemePreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") {
      return saved;
    }
  } catch {
    // ignore storage access errors
  }
  return "light";
}

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === "light" || pref === "dark") {
    return pref;
  }
  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  ) {
    return "dark";
  }
  return "light";
}

export function getDesignSystemPrefs(): DesignSystemPrefs {
  try {
    const raw = localStorage.getItem(DESIGN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DesignSystemPrefs>;
      return {
        accent:
          parsed.accent === "cobalt" ||
          parsed.accent === "emerald" ||
          parsed.accent === "graphite"
            ? parsed.accent
            : DEFAULT_DESIGN_PREFS.accent,
        density:
          parsed.density === "compact" ||
          parsed.density === "comfortable" ||
          parsed.density === "spacious"
            ? parsed.density
            : DEFAULT_DESIGN_PREFS.density,
        radius:
          parsed.radius === "sharp" ||
          parsed.radius === "default" ||
          parsed.radius === "soft"
            ? parsed.radius
            : DEFAULT_DESIGN_PREFS.radius,
        typeScale:
          parsed.typeScale === "sm" ||
          parsed.typeScale === "md" ||
          parsed.typeScale === "lg"
            ? parsed.typeScale
            : DEFAULT_DESIGN_PREFS.typeScale,
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_DESIGN_PREFS;
}

export function applyDesignSystemPrefs(prefs: DesignSystemPrefs): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.accent = prefs.accent;
  root.dataset.density = prefs.density;

  const radii: Record<RadiusPreset, [string, string]> = {
    sharp: ["4px", "6px"],
    default: ["8px", "10px"],
    soft: ["10px", "12px"],
  };
  const [rMd, rLg] = radii[prefs.radius];
  root.style.setProperty("--radius-md", rMd);
  root.style.setProperty("--radius-lg", rLg);

  const typeSizes: Record<TypeScalePreset, [string, string]> = {
    sm: ["14px", "22px"],
    md: ["15px", "24px"],
    lg: ["16px", "26px"],
  };
  const [bSize, bLine] = typeSizes[prefs.typeScale];
  root.style.setProperty("--body-size", bSize);
  root.style.setProperty("--body-line", bLine);
}

export function setDesignSystemPrefs(prefs: DesignSystemPrefs): void {
  try {
    localStorage.setItem(DESIGN_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
  applyDesignSystemPrefs(prefs);
}

export function resetDesignSystemPrefs(): DesignSystemPrefs {
  setDesignSystemPrefs(DEFAULT_DESIGN_PREFS);
  return DEFAULT_DESIGN_PREFS;
}

export function applyTheme(pref: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(pref);
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
    applyDesignSystemPrefs(getDesignSystemPrefs());
  }
  return resolved;
}

export function setThemePreference(pref: ThemePreference): ResolvedTheme {
  try {
    localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // ignore storage access errors
  }
  return applyTheme(pref);
}

export function subscribeSystemTheme(
  onChange: (resolved: ResolvedTheme) => void,
): () => void {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const handler = () => {
    const pref = getThemePreference();
    if (pref === "system") {
      onChange(applyTheme("system"));
    }
  };
  mq.addEventListener("change", handler);
  return () => mq.removeEventListener("change", handler);
}
