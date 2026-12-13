export type PlanChapterSummary = {
  id: string;
  title: string;
  share_token: string;
  country?: string | null;
  category?: string | null;
  event_date?: string | null;
  end_date?: string | null;
};

export type Plan = {
  id: string;
  owner_id: string;
  chapter_id: string | null;
  title: string;
  country: string | null;
  start_date: string | null;
  end_date: string | null;
  share_token: string;
  show_on_chapter: boolean;
  companion_enabled: boolean;
  pin_version: number;
  created_at: string;
  updated_at: string;
  day_count?: number;
  linked_chapter: PlanChapterSummary | null;
};

export type PlanDay = {
  id: string;
  plan_id: string;
  day_number: number;
  plan_date: string | null;
  title: string;
  summary: string | null;
  linked_subchapter_id: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  linked_subchapter: {
    id: string;
    title: string;
    photo_count: number;
  } | null;
};

export type PlanStop = {
  id: string;
  day_id: string;
  plan_id: string;
  start_time: string | null;
  title: string;
  address: string | null;
  map_url: string | null;
  drive_duration: string | null;
  notes: string | null;
  backup_option: string | null;
  added_by: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type PlanDetail = {
  plan: Plan;
  days: PlanDay[];
  stops: PlanStop[];
  unlinkedChapters: PlanChapterSummary[];
};
