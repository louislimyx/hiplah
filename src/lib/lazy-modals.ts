// Shared loaders so a hover/focus can start the chunk download before the
// next/dynamic component mounts; the later dynamic() resolves from the module cache.
export const loadShareQrModal = () => import("@/components/ShareQrModal");
export const loadChaptersCalendarModal = () =>
  import("@/components/ChaptersCalendarModal");
export const loadChaptersMapModal = () =>
  import("@/components/ChaptersMapModal");
export const loadChapterItineraryModal = () =>
  import("@/components/ChapterItineraryModal");
export const loadCreatePlanModal = () =>
  import("@/components/CreatePlanModal");
export const loadCreateChapterModal = () =>
  import("@/components/CreateChapterModal");
export const loadCreateExpenseTrackerModal = () =>
  import("@/components/CreateExpenseTrackerModal");
export const loadExpenseEntryModal = () =>
  import("@/components/ExpenseEntryModal");
export const loadFinanceAiImportModal = () =>
  import("@/components/FinanceAiImportModal");
export const loadChapterBookView = () =>
  import("@/components/ChapterBookView");
