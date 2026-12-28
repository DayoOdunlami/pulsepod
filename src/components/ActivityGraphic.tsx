import type { DrillMode } from '../domain/drills';

interface ActivityGraphicProps {
  mode: DrillMode;
  className?: string;
}

/**
 * Bespoke geometric SVG emblems representing each physical pod mechanic at a glance.
 * Designed to read clearly in both Gym Dark and Daylight Light themes without text clutter.
 */
export function ActivityGraphic({ mode, className = '' }: ActivityGraphicProps) {
  switch (mode) {
    case 'speed_reflex':
      return (
        <svg viewBox="0 0 120 72" className={`activity-svg ${className}`} aria-hidden="true">
          <path
            d="M 18 54 A 44 44 0 0 1 102 54"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.18"
            strokeWidth="2"
            strokeDasharray="3 4"
          />
          <circle cx="20" cy="52" r="7" fill="currentColor" fillOpacity="0.16" />
          <circle cx="36" cy="28" r="7" fill="currentColor" fillOpacity="0.16" />
          <circle cx="60" cy="18" r="15" fill="#22d3ee" fillOpacity="0.16" />
          <circle cx="60" cy="18" r="9.5" fill="#22d3ee" />
          <circle cx="60" cy="18" r="4" fill="#ffffff" fillOpacity="0.8" />
          <circle cx="84" cy="28" r="7" fill="currentColor" fillOpacity="0.16" />
          <circle cx="100" cy="52" r="7" fill="currentColor" fillOpacity="0.16" />
        </svg>
      );

    case 'go_no_go':
      return (
        <svg viewBox="0 0 120 72" className={`activity-svg ${className}`} aria-hidden="true">
          <circle cx="38" cy="36" r="20" fill="#22c55e" fillOpacity="0.16" />
          <circle cx="38" cy="36" r="13" fill="#22c55e" />
          <path
            d="M 32.5 36.2 L 36.2 40 L 43.8 32"
            fill="none"
            stroke="#05210e"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="82" cy="36" r="18" fill="#ef4444" fillOpacity="0.14" />
          <circle cx="82" cy="36" r="12" fill="none" stroke="#ef4444" strokeWidth="2.8" />
          <line x1="74" y1="28" x2="90" y2="44" stroke="#ef4444" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );

    case 'color_hunt':
      return (
        <svg viewBox="0 0 120 72" className={`activity-svg ${className}`} aria-hidden="true">
          <circle cx="36" cy="24" r="9" fill="#22d3ee" fillOpacity="0.88" />
          <circle cx="84" cy="24" r="9" fill="#f59e0b" fillOpacity="0.88" />
          <circle cx="36" cy="50" r="9" fill="#d946ef" fillOpacity="0.88" />
          <circle cx="84" cy="50" r="14" fill="#22c55e" fillOpacity="0.2" />
          <circle cx="84" cy="50" r="9" fill="#22c55e" />
          <circle cx="84" cy="50" r="16" fill="none" stroke="#22c55e" strokeWidth="1.6" strokeDasharray="3 3" />
        </svg>
      );

    case 'home_base':
      return (
        <svg viewBox="0 0 120 72" className={`activity-svg ${className}`} aria-hidden="true">
          <line x1="60" y1="54" x2="26" y2="26" stroke="currentColor" strokeOpacity="0.24" strokeWidth="2" />
          <line x1="60" y1="54" x2="60" y2="16" stroke="#22d3ee" strokeOpacity="0.65" strokeWidth="2.2" />
          <line x1="60" y1="54" x2="94" y2="26" stroke="currentColor" strokeOpacity="0.24" strokeWidth="2" />
          <circle cx="26" cy="26" r="7" fill="currentColor" fillOpacity="0.18" />
          <circle cx="60" cy="16" r="8.5" fill="#22d3ee" />
          <circle cx="94" cy="26" r="7" fill="currentColor" fillOpacity="0.18" />
          <circle cx="60" cy="54" r="13" fill="#f4f6f8" fillOpacity="0.16" />
          <circle cx="60" cy="54" r="8.5" fill="#38bdf8" />
          <circle cx="60" cy="54" r="3.5" fill="#ffffff" />
        </svg>
      );

    case 'survival':
      return (
        <svg viewBox="0 0 120 72" className={`activity-svg ${className}`} aria-hidden="true">
          <circle cx="60" cy="36" r="28" fill="none" stroke="#f59e0b" strokeOpacity="0.25" strokeWidth="2" />
          <circle cx="60" cy="36" r="20" fill="none" stroke="#f59e0b" strokeOpacity="0.52" strokeWidth="2.4" />
          <circle cx="60" cy="36" r="12" fill="#ef4444" fillOpacity="0.24" />
          <circle cx="60" cy="36" r="8" fill="#ef4444" />
          <circle cx="60" cy="36" r="3" fill="#ffffff" />
        </svg>
      );

    case 'hot_cold_radar':
      return (
        <svg viewBox="0 0 120 72" className={`activity-svg ${className}`} aria-hidden="true">
          <circle cx="60" cy="36" r="29" fill="none" stroke="#3b82f6" strokeOpacity="0.35" strokeWidth="1.8" />
          <circle cx="60" cy="36" r="20" fill="none" stroke="#22d3ee" strokeOpacity="0.5" strokeWidth="1.8" />
          <circle cx="60" cy="36" r="11" fill="none" stroke="#f97316" strokeOpacity="0.7" strokeWidth="2" />
          <path d="M 60 36 L 81 18" stroke="#ef4444" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="77" cy="21" r="6" fill="#ef4444" fillOpacity="0.28" />
          <circle cx="77" cy="21" r="3.6" fill="#ef4444" />
          <circle cx="60" cy="36" r="3.5" fill="currentColor" />
        </svg>
      );

    case 'quiz_buzzer':
      return (
        <svg viewBox="0 0 120 72" className={`activity-svg ${className}`} aria-hidden="true">
          <circle cx="24" cy="40" r="8" fill="#22d3ee" fillOpacity="0.35" />
          <circle cx="50" cy="34" r="17" fill="#f59e0b" fillOpacity="0.2" />
          <circle cx="50" cy="34" r="11" fill="#f59e0b" />
          <circle cx="50" cy="34" r="4.5" fill="#ffffff" fillOpacity="0.85" />
          <circle cx="78" cy="40" r="8" fill="#22c55e" fillOpacity="0.35" />
          <circle cx="100" cy="40" r="8" fill="#d946ef" fillOpacity="0.35" />
        </svg>
      );

    case 'hot_potato':
      return (
        <svg viewBox="0 0 120 72" className={`activity-svg ${className}`} aria-hidden="true">
          <circle cx="60" cy="40" r="21" fill="#f97316" fillOpacity="0.16" />
          <circle cx="60" cy="40" r="14" fill="#f97316" />
          <path
            d="M 60 26 C 60 17, 72 15, 76 11"
            fill="none"
            stroke="#facc15"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <circle cx="78" cy="10" r="4.5" fill="#ef4444" />
          <circle cx="60" cy="40" r="5" fill="#ffffff" fillOpacity="0.7" />
        </svg>
      );

    case 'tug_of_war':
      return (
        <svg viewBox="0 0 120 72" className={`activity-svg ${className}`} aria-hidden="true">
          <line x1="14" y1="36" x2="106" y2="36" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" strokeLinecap="round" />
          <line x1="60" y1="16" x2="60" y2="56" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.8" strokeDasharray="3 3" />
          <circle cx="20" cy="36" r="7" fill="#22d3ee" fillOpacity="0.55" />
          <circle cx="38" cy="36" r="7.5" fill="#22d3ee" fillOpacity="0.8" />
          <circle cx="51" cy="36" r="9" fill="#22d3ee" />
          <circle cx="69" cy="36" r="9" fill="#f59e0b" />
          <circle cx="82" cy="36" r="7.5" fill="#f59e0b" fillOpacity="0.8" />
          <circle cx="100" cy="36" r="7" fill="#f59e0b" fillOpacity="0.55" />
        </svg>
      );

    case 'versus_2p':
      return (
        <svg viewBox="0 0 120 72" className={`activity-svg ${className}`} aria-hidden="true">
          <rect x="14" y="14" width="40" height="44" rx="12" fill="#22d3ee" fillOpacity="0.12" stroke="#22d3ee" strokeOpacity="0.38" />
          <rect x="66" y="14" width="40" height="44" rx="12" fill="#f59e0b" fillOpacity="0.12" stroke="#f59e0b" strokeOpacity="0.38" />
          <circle cx="34" cy="36" r="9" fill="#22d3ee" />
          <circle cx="86" cy="36" r="9" fill="#f59e0b" />
        </svg>
      );

    case 'memory_sequence':
      return (
        <svg viewBox="0 0 120 72" className={`activity-svg ${className}`} aria-hidden="true">
          <polyline
            points="24,48 48,22 74,48 96,22"
            fill="none"
            stroke="#a855f7"
            strokeOpacity="0.55"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="48" r="7.5" fill="#a855f7" fillOpacity="0.55" />
          <circle cx="48" cy="22" r="8" fill="#a855f7" fillOpacity="0.75" />
          <circle cx="74" cy="48" r="8.5" fill="#a855f7" fillOpacity="0.9" />
          <circle cx="96" cy="22" r="10" fill="#a855f7" />
          <circle cx="96" cy="22" r="4" fill="#ffffff" fillOpacity="0.85" />
        </svg>
      );

    case 'all_out':
    default:
      return (
        <svg viewBox="0 0 120 72" className={`activity-svg ${className}`} aria-hidden="true">
          {[32, 60, 88].map((cx) =>
            [24, 48].map((cy) => (
              <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="8.5" fill="#22c55e" fillOpacity="0.88" />
            ))
          )}
        </svg>
      );
  }
}
