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
export const loadUnifiedCreateModal = () =>
  import("@/components/UnifiedCreateModal");
export const loadUnifiedShareModal = () =>
  import("@/components/UnifiedShareModal");
export const loadCreateExpenseTrackerModal = () =>
  import("@/components/CreateExpenseTrackerModal");
export const loadExpenseEntryModal = () =>
  import("@/components/ExpenseEntryModal");
export const loadFinanceAiImportModal = () =>
  import("@/components/FinanceAiImportModal");
export const loadChapterBookView = () =>
  import("@/components/ChapterBookView");
export const loadCreateVaultModal = () =>
  import("@/components/CreateVaultModal");
export const loadVaultBookingModal = () =>
  import("@/components/VaultBookingModal");
export const loadVaultAiImportModal = () =>
  import("@/components/VaultAiImportModal");
export const loadVaultDriverCardModal = () =>
  import("@/components/VaultDriverCardModal");
export const loadVaultTicketViewerModal = () =>
  import("@/components/VaultTicketViewerModal");

export const loadVaultEmailViewerModal = () =>
  import("@/components/VaultEmailViewerModal");

export const loadVaultReviewModal = () =>
  import("@/components/VaultReviewModal");
export const loadPushToPlanModal = () =>
  import("@/components/PushToPlanModal");
export const loadPushToFinanceModal = () =>
  import("@/components/PushToFinanceModal");
export const loadVideoUploadModal = () =>
  import("@/components/VideoUploadModal");
export const loadPlanAiImportModal = () =>
  import("@/components/PlanAiImportModal");
export const loadVaultBookingDrawer = () =>
  import("@/components/VaultBookingDrawer");
export const loadManageSubchaptersModal = () =>
  import("@/components/ManageSubchaptersModal");
export const loadDuplicateUploadModal = () =>
  import("@/components/DuplicateUploadModal");
