export type PlanChapterSummary = {
  id: string;
  title: string;
  share_token?: string;
  country?: string | null;
  category?: string | null;
  event_date?: string | null;
  end_date?: string | null;
  subchapter_count?: number;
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
  has_pin?: boolean;
  created_at: string;
  updated_at: string;
  day_count?: number;
  linked_chapter: PlanChapterSummary | null;
  coverThumbnailUrl?: string | null;
};

export type PlanDay = {
  id: string;
  plan_id: string;
  day_number: number;
  plan_date: string | null;
  title: string;
  summary: string | null;
  night_area: string | null;
  stay_name: string | null;
  stay_map_url: string | null;
  stay_latitude?: number | null;
  stay_longitude?: number | null;
  transports: string[];
  linked_subchapter_id: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  linked_subchapter: {
    id: string;
    title: string;
    photo_count: number;
    event_date?: string | null;
    sort_order?: number;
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
  latitude?: number | null;
  longitude?: number | null;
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
  linkedFinanceTracker?: { id: string; title: string } | null;
  linkedVault?: { id: string; title: string } | null;
};

export type PublicPlanStop = Pick<
  PlanStop,
  | "id"
  | "start_time"
  | "title"
  | "address"
  | "map_url"
  | "latitude"
  | "longitude"
  | "drive_duration"
  | "notes"
  | "backup_option"
  | "added_by"
  | "sort_order"
>;

export type PublicPlanDay = Pick<
  PlanDay,
  "id" | "day_number" | "plan_date" | "title" | "summary" | "linked_subchapter_id"
  | "night_area" | "stay_name" | "stay_map_url" | "stay_latitude" | "stay_longitude" | "transports"
> & {
  stops: PublicPlanStop[];
};

export type PublicItinerary = {
  title: string;
  country: string | null;
  start_date: string | null;
  end_date: string | null;
  days: PublicPlanDay[];
};
