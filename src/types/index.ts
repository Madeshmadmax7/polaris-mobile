// ── API Response Models — mirroring the backend schemas ────

export interface User {
  id: string;
  email: string;
  username: string;
  role: 'student' | 'parent';
  is_active: boolean;
  focus_mode_until: string | null;
  created_at: string;
}

export interface DailyScore {
  date: string;
  productivity_score: number;
  focus_factor: number;
  total_active_minutes: number;
  productive_minutes: number;
  neutral_minutes: number;
  distracting_minutes: number;
  tab_switches: number;
  quiz_average: number | null;
  top_domains: DomainEntry[];
}

export interface DomainEntry {
  domain: string;
  seconds: number;
  category: 'productive' | 'neutral' | 'distracting';
  windows?: { title: string }[];
}

export interface ProductivityTrend {
  average_score: number;
  trend: string;
  scores: DailyScore[];
}

export interface StreakData {
  current_streak: number;
  longest_streak: number;
  total_active_days: number;
  today_active: boolean;
  last_active_date: string | null;
}

export interface WeeklyReport {
  period: { start: string; end: string };
  this_week: {
    total_minutes: number;
    productive_minutes: number;
    distracting_minutes: number;
    chapters_completed: number;
    quiz_average: number | null;
    active_days: number;
    top_topics: { title: string; seconds: number }[];
  };
  vs_last_week: {
    productive_minutes_change: number | null;
    chapters_change: number | null;
    quiz_change: number | null;
  };
}

export interface FocusPreset {
  label: string;
  seconds: number;
  description: string;
}

export const FOCUS_PRESETS: FocusPreset[] = [
  { label: '25m', seconds: 25 * 60, description: 'Sprint Focus' },
  { label: '50m', seconds: 50 * 60, description: 'Deep Work' },
  { label: '90m', seconds: 90 * 60, description: 'Ultra Focus' },
  { label: '5m', seconds: 5 * 60, description: 'Quick Break' },
];

export interface CategorySummary {
  seconds: number;
  formatted_time: string;
  percentage: number;
}

export interface DashboardStats {
  total_seconds: number;
  formatted_total_time: string;
  category_summary: {
    productive: CategorySummary;
    neutral: CategorySummary;
    distracting: CategorySummary;
  };
  sites: SiteEntry[];
}

export interface SiteEntry {
  domain: string;
  category: string;
  total_seconds: number;
  formatted_time: string;
  percentage: number;
  visit_count: number;
}
