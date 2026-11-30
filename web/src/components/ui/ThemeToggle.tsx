import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import {
  getThemePreference,
  setThemePreference,
  subscribeSystemTheme,
  type ThemePreference,
} from "../../lib/theme";

const OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  Icon: typeof Sun;
}> = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
];

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [pref, setPref] = useState<ThemePreference>(() => getThemePreference());

  useEffect(() => {
    return subscribeSystemTheme(() => {
      setPref(getThemePreference());
    });
  }, []);

  const choose = (next: ThemePreference) => {
    setThemePreference(next);
    setPref(next);
  };

  return (
    <div
      role="radiogroup"
      aria-label="Theme preference"
      className={`inline-flex items-center p-0.5 rounded-md border border-border bg-surface ${
        compact ? "flex-col" : "w-full"
      }`}
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = pref === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${label} theme`}
            onClick={() => choose(value)}
            className={`min-h-8 flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded-md text-[12px] leading-4 font-medium transition-colors duration-120 cursor-pointer ${
              active
                ? "bg-accent-soft text-accent"
                : "text-text-2 hover:text-text hover:bg-surface-2"
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            {!compact ? <span>{label}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
