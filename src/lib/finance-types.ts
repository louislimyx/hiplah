import type { MemberBalance, SuggestedSettlement } from "@/lib/financeMath";

export type FinanceLinkedChapter = {
  id: string;
  title: string;
  share_token: string;
  country: string | null;
  event_date: string | null;
  end_date: string | null;
};

export type FinanceLinkedPlan = {
  id: string;
  title: string;
  country: string | null;
  start_date: string | null;
  end_date: string | null;
  chapter_id: string | null;
};

export type FinancePlanDaySummary = {
  id: string;
  day_number: number;
  plan_date: string | null;
  title: string;
  sort_order: number;
};

export type ExpenseTrackerSummary = {
  id: string;
  owner_id: string;
  title: string;
  base_currency: string;
  fx_rates: Record<string, number>;
  chapter_id: string | null;
  plan_id: string | null;
  companion_enabled: boolean;
  created_at: string;
  updated_at: string;
  total_spent_minor: number;
  expense_count: number;
  member_count: number;
  linked_chapter: FinanceLinkedChapter | null;
  linked_plan: FinanceLinkedPlan | null;
  coverThumbnailUrl: string | null;
};

export type ExpenseTrackerMember = {
  id: string;
  tracker_id: string;
  name: string;
  sort_order: number;
  created_at: string;
};

export type ExpenseEntrySplit = {
  id: string;
  entry_id: string;
  member_id: string;
  share_value: number | null;
  amount_minor: number;
  base_amount_minor: number;
};

export type ExpenseEntry = {
  id: string;
  tracker_id: string;
  client_tx_id: string | null;
  entry_type: "expense" | "settlement";
  title: string;
  category: string;
  amount_minor: number;
  currency: string;
  fx_rate: number;
  base_amount_minor: number;
  paid_by_member_id: string;
  split_type: "equal" | "exact" | "shares" | "settlement";
  plan_day_id: string | null;
  expense_date: string | null;
  notes: string | null;
  added_by: string | null;
  created_at: string;
  updated_at: string;
  splits: ExpenseEntrySplit[];
};

export type ExpenseTrackerDetail = {
  tracker: {
    id: string;
    owner_id: string;
    title: string;
    base_currency: string;
    fx_rates: Record<string, number>;
    chapter_id: string | null;
    plan_id: string | null;
    share_token: string;
    companion_enabled: boolean;
    created_at: string;
    updated_at: string;
  };
  members: ExpenseTrackerMember[];
  entries: ExpenseEntry[];
  linked_chapter: FinanceLinkedChapter | null;
  linked_plan: FinanceLinkedPlan | null;
  plan_days: FinancePlanDaySummary[];
  balances: MemberBalance[];
  settlements: SuggestedSettlement[];
  total_spent_minor: number;
};

export type FinanceCompanionDetail = {
  tracker: {
    id: string;
    title: string;
    base_currency: string;
    fx_rates: Record<string, number>;
    created_at: string;
    updated_at: string;
  };
  members: ExpenseTrackerMember[];
  entries: ExpenseEntry[];
  plan_days: FinancePlanDaySummary[];
  balances: MemberBalance[];
  settlements: SuggestedSettlement[];
  total_spent_minor: number;
};

export type FxRatesResponse = {
  base: string;
  rates: Record<string, number>;
  updatedAt: string;
  attribution: string;
};

export type LinkableChapterOption = {
  id: string;
  title: string;
  country: string | null;
  event_date: string | null;
  end_date: string | null;
  linked_plan_id: string | null;
};

export type LinkablePlanOption = {
  id: string;
  title: string;
  country: string | null;
  start_date: string | null;
  end_date: string | null;
  chapter_id: string | null;
};
