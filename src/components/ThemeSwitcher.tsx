import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '../lib/theme';

interface ThemeSwitcherProps {
  preference: ThemePreference;
  onChange: (pref: ThemePreference) => void;
  compact?: boolean;
}

const OPTIONS: { value: ThemePreference; label: string; title: string; icon: React.ComponentType<{ className?: string }> }[] = [
  {
    value: 'light',
    label: 'Terang',
    title: 'Tampilan terang (cerah)',
    icon: Sun,
  },
  {
    value: 'dark',
    label: 'Gelap',
    title: 'Tampilan gelap nyaman di mata',
    icon: Moon,
  },
  {
    value: 'auto',
    label: 'Otomatis',
    title: 'Otomatis mengikuti tema perangkat/sistem',
    icon: Monitor,
  },
];

export default function ThemeSwitcher({
  preference,
  onChange,
  compact = false,
}: ThemeSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Pilihan tampilan layar"
      className="theme-switcher inline-flex items-center p-0.5 rounded-lg border border-slate-200 bg-slate-100 shrink-0"
    >
      {OPTIONS.map(({ value, label, title, icon: Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            title={title}
            aria-pressed={active}
            onClick={() => onChange(value)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              compact ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs flex-1'
            } ${
              active
                ? 'theme-switcher-active bg-white text-emerald-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} />
            <span className={compact ? 'hidden md:inline' : ''}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
