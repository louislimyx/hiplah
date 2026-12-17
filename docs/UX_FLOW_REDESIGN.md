# hiplah UX Flow Redesign Blueprint

**Scope:** End-to-end UX and state-flow redesign for **hiplah Plan** and **hiplah Chapters** (creation, editing, linking, syncing, sharing, and mobile `390px` ergonomics) with **zero loss of functionality** and **zero required database migrations**.

**Status:** Implemented on `dev` (Passes 1, 2, and 3 complete; Finalized Design Decisions Applied)

### Approved Design Decisions
1. **Stay & Transport default state:** Collapsed by default on both mobile (`390px`) and desktop, displaying a crisp 1-line summary (`Area · Hotel / Stay · Transports`) with an `Edit` toggle (auto-expanding when clicking `Edit` or `Copy from Day N-1`).
2. **Unsaved edits on Day / Subchapter / Tab switch:** Use a **Confirm Prompt** (`Save & continue`, `Discard`, `Stay`) instead of silent auto-flush, paired with the sticky dirty-state Save Bar while editing.
3. **Plans Hub Creation Button (`/dashboard/plans`):** Single **`+ New Plan`** button only in the Hub header (remove the separate `Import from AI` Hub button). Clicking `+ New Plan` or the empty-state CTA opens the unified Create Plan modal (`Start manually` | `Import from AI`). Keep `Import from AI` inside the Plan Editor for appending/replacing days on existing plans.

---

## 1. Current-State Friction Audit

Direct inspection of the repository revealed 12 concrete UX and state-management bottlenecks across Plans, Chapters, and shared controls.

### 1.1 Creation Fragmentation
1. **Duplicate Creation Flows on Plans Hub (`PlansHub.tsx` + `PlanAiImportModal.tsx`):**
   - `/dashboard/plans` splits creation into two separate header actions (`Import from AI` and `+ New Plan`) that open two completely different modals.
   - Both modals duplicate the exact same tail fields: Plan Title, `CountrySelect`, `Also create a photo chapter`, `ChapterSelect` ("Or link an existing chapter"), and `Itinerary on chapter` (`Private` / `Show on chapter`).
2. **Asymmetric Creation Between Plans and Chapters (`PlansHub.tsx` vs. `src/app/dashboard/chapters/new/page.tsx` + `ChapterBuilder.tsx`):**
   - Plans create inside a focused modal and land directly in the editor.
   - Chapters navigate to a full-page "draft builder" (`/dashboard/chapters/new`) where dropping a photo or adding a subchapter silently creates a real database record titled `"Untitled Chapter"` via `ensureChapter()` and mutates the browser URL with `window.history.replaceState`.
   - Worse, in draft mode the `Chapter Plan` linking controls are hidden, so creators cannot link an existing standalone Plan while creating a Chapter (unlike Plan creation, which lets you link an existing Chapter upfront).

### 1.2 Overloaded Single-Page Editors (Severe on `390px` Mobile)
3. **Mega-Scroll Plan Editor (`TripPlanWorkspace.tsx`, 1,406 lines):**
   - One single vertical column stacks: Back link -> `PlanMetaEditor` (Title + Country + DateRange + Save + Import from AI + View Plan) -> Linked Chapter Bar (`Open Chapter` + `Sync with Chapter` + `Unlink`) -> `TripDaySwitcher` -> `ActiveDayEditor` (Title + Date + Save Day + Summary + always-expanded `NIGHT & TRANSPORT` box with 3 inputs + chip input + 7 suggestion chips + Subchapter link + Delete Day) -> `TripStopTimeline` -> `PLAN SETTINGS` (`CompanionAccessCard` + `Itinerary on chapter` + `Delete Plan`).
   - On `390px` mobile, a user must scroll past **2.5+ full viewports** of low-frequency metadata, linking, and night-logistics fields just to edit a stop or turn on Companion Access.
4. **Mega-Scroll Chapter Editor (`ChapterBuilder.tsx`, 2,901 lines):**
   - Stacks Title + Subtitle + Action row (`Chapter Plan` + `Sync from Plan` + `Copy Link`) + inline `Plan this chapter` popover + 5-field metadata strip (`Country`, `Category`, `Date Range`, `Visibility`, `Downloads`) + `Save Changes` + Parent `PhotoDropzone` + Parent Photo Grid + Subchapters Sidebar/List + Active Subchapter Bar + Subchapter 4-field metadata form + Subchapter `PhotoDropzone` + Subchapter Photo Grid + bottom `Done & View Chapter` + `Delete Chapter`.
   - On `390px` mobile, a creator opening a linked trip chapter just to upload Day 3 photos must scroll past **7+ form controls and a parent photo dropzone** before reaching the Subchapters list.
5. **Global Navbar Violation in `ChapterBuilder.tsx` (lines 1598-1618):**
   - Unlike `DashboardClient` and `PlanDashboardHeader` (which keep the global top navbar strictly clean: `hiplah` wordmark left; `ProfileMenu` + `WorkspaceMenu` right), `ChapterBuilder` places `← Dashboard` and `View Chapter` inside the global header, and then repeats `Done & View Chapter` at the bottom of the page.

### 1.3 Broken / Confusing Save, Sync & Destructive Action Models
6. **Silent Unsaved Data Loss on Day Switch (`TripPlanWorkspace.tsx`, lines 488 & 891-906):**
   - `<ActiveDayEditor key={activeDay.id} ... />` holds day edits (`title`, `summary`, `planDate`, `nightArea`, `stayName`, `stayMapUrl`, `transports`) in local state. Clicking another day in `TripDaySwitcher` immediately unmounts the component and **silently discards** unsaved edits with no warning or auto-flush.
   - Similarly, `PlanMetaEditor` (`useState(plan.title)`) does not reset if `plan` is updated externally (for example, after an AI import with `updateMetadata: true`).
7. **Five Competing Save/Sync Mechanisms Across Both Editors:**
   - Plan Editor mixes: manual `Save` (plan header), manual `Save day` (active day), modal `Save Stop` (immediate), `Sync with Chapter` (which silently invokes `saveMetadataBeforeSyncRef` and `saveActiveDayBeforeSyncRef`), redundant `Create Subchapter` per day, and instant-save dropdowns (`Itinerary on chapter`, `Link existing chapter`).
   - Chapter Editor mixes: manual `Save Changes` (parent metadata, with no unsaved navigation warning), silent `onBlur` autosave with **zero status indicator** (subchapter metadata), `onBlur` autosave *with* indicator (photo captions), and immediate clicks (photo/subchapter actions).
   - **Hidden bug in `DateRangeSelect.tsx` (lines 76-86):** Its document `pointerdown` listener calls `onComplete?.()` unconditionally even when the calendar popover was never opened, causing `SubchapterEditor` to fire `saveSubchapterDetails()` on random clicks elsewhere on the page.
8. **Three-Step Error Loop in `CompanionAccessCard` (`TripPlanWorkspace.tsx`, lines 1338-1376):**
   - A user trying to enable Companion Access naturally changes `Access` to `Enabled with PIN` first -> blocked with error `"Set a PIN before enabling companion access."`
   - They enter a PIN and click `Set PIN` -> sends `{ enabled: false, pin }` -> PIN saves while access stays **Disabled**.
   - They must return to the `Access` dropdown a second time to enable it.
9. **Unconfirmed Destructive Actions in `TripPlanWorkspace.tsx`:**
   - Clicking `Delete day` (line 1134) or `Delete` on a stop (line 1230) executes `DELETE` immediately with **zero confirmation**, risking accidental data loss on `390px` touchscreens (especially since `Delete day` sits right beside subchapter controls).

### 1.4 Parity Gaps, Broken Controls & Copy Bugs
10. **Hub & View Asymmetry (`DashboardClient.tsx` vs. `PlansHub.tsx` & `PlanViewClient.tsx`):**
    - Chapter cards have two actions (`Edit / Add Photos` + `Copy link` with QR) and clear status badges. Plan cards only show `Edit Plan` with no companion link shortcut or visibility/PIN badge.
    - `PlanViewClient.tsx` (the read-only View page) includes a mutation button (`Sync with Chapter`) in its hero, blurring the View vs. Edit boundary.
11. **Missing Subchapter <-> Plan Day Transparency:**
    - Neither editor tells the user whether a linked Plan and Chapter are **In sync** or **Out of sync**.
    - In `ChapterBuilder`, subchapter cards show no indicator of which Plan Day they correspond to and offer no direct jump back to that day's itinerary.
12. **Small Concrete UI Bugs Found During Audit:**
    - `ChapterBuilder.tsx:1636`: Main chapter title placeholder reads `"Add a caption..."` instead of `"Name this chapter..."`.
    - `ChapterBuilder.tsx:2552 & 2645`: Subchapter visibility `<select>` labels `value="shareable"` as `"On Profile"` even though subchapters can only be `Private` or `Link-only` (and `POST /api/dashboard/chapters` ignores subchapter visibility on creation, always inheriting from parent).
    - `ChapterBuilder.tsx:2678-2681`: Subchapter photo cards render `draggable={true}` but pass no-op handlers (`onDragStart={() => {}}`, `onDrop={() => {}}`), so drag-and-drop photo sorting works on parent photos but silently fails on subchapters.

---

## 2. Unified Mental Model

Learning **hiplah Chapters** should immediately teach you **hiplah Plan** (and vice versa). Both pillars share one calm, predictable 3-screen grammar:

| Mode | hiplah Chapters | hiplah Plan | Core Rule |
| :--- | :--- | :--- | :--- |
| **1. Hub** | `/dashboard` | `/dashboard/plans` | Browse cards, filter/search, open **View** by tapping card cover/title, or tap **Edit** / **Share** in card footer. Single `+ New` CTA. |
| **2. View** | `/c/[shareToken]` | `/dashboard/plans/[id]` | Calm, read-first presentation. Zero settings clutter. Header offers `Edit` + cross-pillar jump (`Itinerary` / `Open Chapter`). |
| **3. Edit** | `/dashboard/chapters/[id]` | `/dashboard/plans/[id]/edit` | Identical workspace shell: clean global navbar -> Workspace Bar (`← Back`, save/sync status, `View`, `Share`) -> **2 Focused Tabs**: **Content** (default) vs. **Settings & Sharing**. |

### Navigation & Chrome Rules (Enforced Everywhere)
- **Global Top Navbar (Row 0):** Strictly minimal across both pillars using the exact `PlanDashboardHeader` layout: `hiplah` wordmark on left; optional quota pill (on `/dashboard` only), `ProfileMenu` avatar, and `WorkspaceMenu` burger on right. Zero page actions (`← Dashboard`, `View Chapter`, `+ New`) in the global navbar.
- **Workspace Sub-Header (Row 1 inside Editors):**
  - Left: `← Chapters` or `← Plans` + live Save pill (`Saved` / `Unsaved`) + live Sync pill when linked (`In sync` or `Sync needed`).
  - Right: `View Chapter` or `View Plan` + quick `Share` trigger (opens QR/Link modal for Chapters; opens/jumps to Companion Link for Plans).
- **Two-Tab Workspace Switcher (Row 2 inside Editors):**
  - **Plan Editor:** `Itinerary` (default) · `Settings & Sharing`
  - **Chapter Editor:** `Photos` (default) · `Details & Sharing`
  - *Why 2 tabs instead of 3+?* Two tabs are instantly scannable on `390px` mobile without scrolling, keep high-frequency content authoring (stops/days, photos/subchapters) 100% above the fold, and group all low-frequency controls (metadata, chapter linking, visibility, downloads, companion PIN, deletion) in one predictable home.

---

## 3. Redesigned End-to-End User Flows

### Flow A: Creating a Plan (Unified Manual + Bring Your Own AI)

Replaces two overlapping modals with **one unified Create Plan Modal**. Power users can still enter directly on either mode, and both modes share one linking & visibility footer.

```mermaid
flowchart TD
    Hub["/dashboard/plans (Plans Hub)"] -->|"Tap '+ New Plan' (single Hub CTA)"| Modal["Unified Create Plan Modal"]
    Modal --> Switch{"Choose start method"}
    Switch -->|"Start manually"| Manual["Step 1: Title, Country, Date Range"]
    Switch -->|"Import from AI"| ModalAI["AI Import Tab"]
    ModalAI --> Prompt["1. Pick 'Convert chat' or 'From scratch' -> Copy Prompt"]
    Prompt --> Paste["2. Paste JSON -> Parse & Preview (days, stays, stops, warnings)"]
    Paste --> ReviewMeta["3. Review Title & Country"]
    Manual --> SharedFooter["Shared Footer: Photo Chapter Link (Standalone / Create New / Link Existing) + Itinerary on Chapter (Private / Show)"]
    ReviewMeta --> SharedFooter
    SharedFooter -->|"Create Plan"| Target{"Which mode?"}
    Target -->|"Manual"| EditPlan["/dashboard/plans/[id]/edit (Itinerary Tab)"]
    Target -->|"AI Import"| ViewPlan["/dashboard/plans/[id] (Option C View, ready to review)"]
```

- **Step count:**
  - Manual standalone plan: **3 steps** (`+ New Plan` -> Title/Dates -> `Create Plan`).
  - AI-imported linked plan: **4 steps** (`+ New Plan` -> `Import from AI` -> Copy prompt -> Paste & Preview -> Choose Chapter link + `Create Plan`).
- **Key win:** Eliminates duplicated Title / Country / Chapter Linking / `Itinerary on chapter` UI between `PlansHub.tsx` and `PlanAiImportModal.tsx`.

---

### Flow B: Editing a Plan (Days, Logistics, Stops, Settings, Companion PIN, Sync)

```mermaid
flowchart LR
    Edit["/dashboard/plans/[id]/edit"] --> Tab1["Tab 1: Itinerary (Default)"]
    Edit --> Tab2["Tab 2: Settings & Sharing"]

    Tab1 --> DayBar["Horizontal Day Strip: Day 1 | Day 2 | ... | + Day | Import AI"]
    DayBar --> DayCard["Active Day Card: Title, Date, Summary, Collapsible 'Stay & Transport' (Area, Hotel, Map, Copy Day N-1, Chips)"]
    DayCard --> DayPhotoLink["Linked Subchapter Pill: 'Day 2 Photos (12)' or 'Sync to create subchapter'"]
    DayCard --> Stops["Stop Timeline: Reorder, Edit, Delete (inline confirm), '+ Add Stop' Modal"]

    Tab2 --> Meta["Plan Details: Title, Country, Date Range"]
    Tab2 --> LinkCard["Photo Chapter Link & Sync: Link/Create/Unlink + Live Sync Diff + 'Itinerary on chapter'"]
    Tab2 --> Companion["Companion Access: One-step PIN + Enable, Copy Link, Change PIN, Reset Link, Disable"]
    Tab2 --> Danger["Danger Zone: Delete Plan (photos stay untouched)"]
```

- **Companion PIN Flow Fix (3 steps -> 1 step):**
  - When Companion Access is off and no PIN exists: show the 4-to-8-digit PIN input directly with a single primary button **`Enable with PIN`**. Clicking it saves the PIN and enables access in one API request (`PATCH /api/plans/[id]/companion` with `{ enabled: true, pin }`), immediately revealing the copyable `/plan/[planToken]` link.
  - When already enabled: show the active link + `Copy Link`, a `Change PIN` inline row, `Reset Link` (with inline confirm), and a `Disable` button.
- **Companion Mode (`/plan/[planToken]`):** Unchanged zero-account unlock flow; when editing stops, reuses the exact streamlined **Tab 1 (`Itinerary`)** layout (without Tab 2 owner settings) so companions also get the collapsible `Stay & Transport` accordion and zero-data-loss day switching.

---

### Flow C: Creating & Organizing a Chapter (Unified Modal + Section-Focused Editor)

```mermaid
flowchart TD
    Dash["/dashboard (Chapters Hub)"] -->|"+ New Chapter"| CreateModal["Create Chapter Modal: Title, Subtitle (opt), Country, Category, Dates, Visibility, Downloads, Optional Link to Standalone Plan"]
    CreateModal -->|"Create Chapter"| EditCh["/dashboard/chapters/[id]"]
    EditCh --> TabP["Tab 1: Photos (Default)"]
    EditCh --> TabD["Tab 2: Details & Sharing"]

    TabP --> SectionBar["Horizontal Section Strip: Main Photos (N) | Day 1 (12) | Day 2 (8) | + Subchapter"]
    SectionBar --> SubMeta["Collapsible 'Subchapter details' (only when a subchapter is selected): Title, Subtitle, City, Category, Dates, Visibility (Private / Link-only), Copy Link, Reorder, Delete"]
    SectionBar --> Upload["Active Section Dropzone + Failed Uploads Retry Queue + Visual Duplicate Modal"]
    Upload --> Grid["Photo Sort ('Sort by time taken') + Drag-and-Drop / Arrow Photo Grid (Captions, Cover, Delete)"]

    TabD --> Details["Chapter Details: Title, Subtitle, Country, Category, Dates"]
    TabD --> Access["Sharing & Access: Visibility (Private / Link-only / On Profile), Downloads (Everyone / Only me), Copy Link & QR Card"]
    TabD --> PlanLink["Linked Plan: Open Plan, Sync from Plan (with diff), Create Linked Plan, or Link Existing Standalone Plan"]
    TabD --> DeleteCh["Danger Zone: Delete Chapter & All Photos (inline confirm)"]
```

- **Key wins:**
  - Eliminates the phantom `"Untitled Chapter"` draft flow on `/dashboard/chapters/new` (keep `/dashboard/chapters/new` as a fallback route that opens the same clean creation form so bookmarks never break).
  - Replaces two stacked photo workspaces (Parent + Subchapter) with **one focused active section switcher**, bringing upload and curation directly above the fold on `390px` mobile.
  - Enables linking a standalone Plan right during Chapter creation (matching Plan creation).

---

### Flow D: Two-Way Navigation & Syncing Between a Linked Plan and Chapter

```mermaid
flowchart LR
    PlanView["Plan View\n/dashboard/plans/[id]"] <-->|"Open Chapter / Itinerary"| ChView["Chapter View\n/c/[shareToken]"]
    PlanEdit["Plan Editor\n/dashboard/plans/[id]/edit"] <-->|"Open Chapter / Open Plan"| ChEdit["Chapter Editor\n/dashboard/chapters/[id]"]
    PlanDay["Plan Day N\n(View or Edit)"] -->|"Day N Photos (12)"| ChSub["Chapter Editor\n?section=[subchapterId]"]
    ChSub -->|"View Day N Plan"| PlanDayQuery["Plan View / Edit\n?day=[dayId]"]
    PublicDrawer["Public Itinerary Drawer\non /c/[shareToken]"] -->|"View Day Photos"| ViewerSub["ChapterViewer\nActive Subchapter N"]
```

- **New small quality-of-life link (`?day=[dayId]`):** Just as Chapter Builder already supports `?section=[subchapterId]` to open straight to Day N's photos, Plan View and Plan Editor will accept `?day=[dayId]` so jumping from Day N's subchapter in Chapter Builder lands directly on Day N's itinerary.
- **Explicit Photo-Safety Rule (Explained Plainly in UI):**
  - Sync pushes Plan metadata (`title`, `country`, `dates`) and day structure (`day title`, `plan date`, `order`, plus creating missing day subchapters up to the 30-subchapter cap) to the Chapter.
  - **Deleting a Plan day or replacing days via AI never deletes photo subchapters**; those subchapters simply remain in the Chapter with all photos intact.

---

## 4. Screen-by-Screen Wireframe Blueprints (Desktop & `390px` Mobile)

### 4.1 Unified Create Plan Modal (Desktop & `390px` Mobile)

```text
+----------------------------------------------------------+
| NEW PLAN                                            [ X ]|
| Create a plan                                            |
|                                                          |
| [ Start manually ]  [ Import from AI ]   <-- Segmented   |
+----------------------------------------------------------+
|  (When "Start manually" selected)                        |
|  Plan title                                              |
|  [ Kyoto autumn trip or weekend celebration            ] |
|  [ Country v ]          [ Date range v ]                 |
|                                                          |
|  (When "Import from AI" selected)                        |
|  1. Copy prompt: [ Convert chat | Start from scratch ]   |
|     [ Copy Prompt ] (prompt preview collapsed/expandable)|
|  2. Paste AI JSON reply -> [ Parse & Preview ]           |
|  3. Preview: "5 days · 18 stops · 4 stays" + day cards   |
|     Plan title [ ... ]  Country [ ... v ]                |
+----------------------------------------------------------+
|  PHOTO CHAPTER (Optional - shared by both modes)         |
|  ( ) Keep standalone for now                             |
|  (•) Also create a linked photo chapter                  |
|  ( ) Link an existing chapter  -> [ ChapterSelect v ]    |
|                                                          |
|  Itinerary on chapter (shown when linked/creating)       |
|  [ Private (only you see it) v ]                         |
+----------------------------------------------------------+
|                              [ Cancel ]  [ Create Plan ] |
+----------------------------------------------------------+
```

- **On `390px` Mobile:** Renders as a full-height sheet with sticky header and sticky footer (`Cancel` / `Create Plan`), Country + Date Range stack 1-column, prompt preview collapses to 3 lines with a `Show full prompt` toggle so the `Copy Prompt` and Paste textarea fit cleanly without endless scrolling.

---

### 4.2 Redesigned Plan Editor (`/dashboard/plans/[id]/edit`)

#### Desktop Layout
```text
========================================================================
 [book] hiplah                                     [Avatar] [Menu]
========================================================================
 <- Plans  |  Hokkaido Road Trip        [Saved] [Sync needed]  [View Plan]
------------------------------------------------------------------------
 [ Itinerary ]   [ Settings & Sharing ]        (right: [Import from AI])
========================================================================

 Day 1 (Oct 12) | Day 2 (Oct 13) | Day 3 (Oct 14) | ... | [ + Day ]
------------------------------------------------------------------------
+----------------------------------------------------------------------+
| DAY 2 · OCT 13                        [Day 2 Photos (14) ↗] [Date v] |
| [ Furano & Biei Hills                                              ] |
| [ Short summary: Lavender fields and blue pond before dusk.        ] |
|                                                                      |
| > Stay & Transport: Furano · New Furano Hotel · Car Rental  [Expand] |
|   (When expanded: Area, Hotel/Stay, Stay Map URL, [Copy from Day 1], |
|    Transport chips + quick-add suggestions + inline [Delete day])    |
+----------------------------------------------------------------------+

 TIMELINE                                                 [ + Add Stop ]
 +--------------------------------------------------------------------+
 | 09:00  | Farm Tomita                         [↑] [↓] [Edit] [Del] |
 | 40 min | Nakafurano, Hokkaido  Maps ↗                              |
 |        | Arrive before tour buses.                                 |
 |        | Rainy-day backup: Cheese Factory workshop                 |
 +--------------------------------------------------------------------+
 | 13:30  | Blue Pond (Shirogane)               [↑] [↓] [Edit] [Del] |
 +--------------------------------------------------------------------+

 (Sticky bottom bar appears ONLY when dirty)
 +--------------------------------------------------------------------+
 | Unsaved edits on Day 2                       [Discard] [Save Day]  |
 +--------------------------------------------------------------------+
```

#### `390px` Mobile Layout (`Itinerary` Tab)
```text
+-------------------------------+
| [book] hiplah     [Av] [Menu] |
+-------------------------------+
| <- Plans    [Saved] [View ->] |
| Hokkaido Road Trip            |
| [Sync needed · Sync now]      |  <-- Shown only when out of sync
+-------------------------------+
| [ Itinerary ] [ Settings ]    |
+-------------------------------+
| [Day 1][Day 2][Day 3][+ Day] >|  <-- Horizontal-only pill scroll
+-------------------------------+
| DAY 2 · OCT 13     [Photos ↗] |
| [ Furano & Biei Hills       ] |
| [ Date: 2026-10-13          ] |
| [ Short summary...          ] |
| v Stay & Transport     [Edit] |  <-- Collapsed by default on mobile!
|   Furano · New Furano Hotel   |
+-------------------------------+
| STOPS (4)        [ + Add ]    |
| +---------------------------+ |
| | 09:00 · 40 min            | |
| | Farm Tomita               | |
| | Nakafurano  Maps ↗        | |
| | [↑] [↓] [Edit] [Delete]   | |
| +---------------------------+ |
+-------------------------------+
| Unsaved changes [Discard][Save]| <-- Sticky thumb bar when dirty
+-------------------------------+
```

#### `Settings & Sharing` Tab (Both Desktop & `390px` Mobile)
```text
1. PLAN DETAILS
   Plan title [ ... ]
   Country [ ... v ]   Date range [ ... v ]
   (Triggers sticky Save bar if modified)

2. PHOTO CHAPTER & SYNC
   Linked: Hokkaido Road Trip  [ Open Chapter ]  [ Unlink ]
   Status: Out of sync - 1 day renamed, 1 new day ready.
   [ Sync with Chapter ]   (Photos stay untouched)
   Itinerary on chapter: [ Private | Show on chapter v ]
   (If standalone: [ Create & Link Chapter ] or [ ChapterSelect v ])

3. COMPANION ACCESS (Zero-account collaboration)
   (If disabled & no PIN yet)
   PIN (4 to 8 digits) [ ____ ]  [ Enable Companion Link ]
   (If enabled)
   Link: /plan/abc123  [ Copy Link ]
   Change PIN: [ ____ ] [ Update PIN ]
   [ Reset Link ]   [ Disable Access ]

4. TOOLS & DANGER ZONE
   [ Import / Replace Days from AI ]
   [ Delete Plan ]  -> inline confirm ("Linked photo chapter stays safe.")
```

---

### 4.3 Redesigned Chapter Editor (`/dashboard/chapters/[id]`)

#### Desktop Layout (`Photos` Tab)
```text
========================================================================
 [book] hiplah                                     [Avatar] [Menu]
========================================================================
 <- Chapters  |  Hokkaido Road Trip     [Saved] [Open Plan ↗] [Share] [View]
------------------------------------------------------------------------
 [ Photos (48) ]   [ Details & Sharing ]      (right: [Sync from Plan] if out of sync)
========================================================================

 [ Main (4) ] [ Day 1 (12) ] [ Day 2 (14) ] [ Day 3 (18) ] [ + Subchapter ]
------------------------------------------------------------------------
+----------------------------------------------------------------------+
| DAY 2: FURANO & BIEI HILLS · 14 / 50 photos    [Plan Day 2 ↗] [Edit] |
| (Clicking [Edit] expands compact Subchapter Details: Title, Subtitle,|
|  City, Category, Dates, Visibility [Private / Link-only], Reorder    |
|  [<- / ->], [Copy Subchapter Link], [Delete Subchapter])             |
+----------------------------------------------------------------------+

+----------------------------------------------------------------------+
|       Drop photos into Day 2: Furano & Biei Hills                    |
|   14 / 50 photos · JPEG, PNG, WebP, HEIC, or HEIF  [ CHOOSE PHOTOS ] |
+----------------------------------------------------------------------+
 [Failed Uploads Panel - only when failed items exist for this section]

 14 photos                                       [ Sort by time taken ]
+------------------+  +------------------+  +------------------+
| [01]     [Cover] |  | [02]             |  | [03]             |
| (Photo Thumb)    |  | (Photo Thumb)    |  | (Photo Thumb)    |
| Caption...       |  | Caption...       |  | Caption...       |
| [Cover] [↑][↓][x]|  | [Set cover] ...  |  | [Set cover] ...  |
+------------------+  +------------------+  +------------------+
  (Drag-and-drop reordering enabled for BOTH parent & subchapters!)
```

#### `390px` Mobile Layout (`Photos` Tab)
```text
+-------------------------------+
| [book] hiplah     [Av] [Menu] |
+-------------------------------+
| <- Chapters  [Share] [View ->]|
| Hokkaido Road Trip            |
| [Plan ↗] [Sync needed · Sync] |
+-------------------------------+
| [ Photos (48) ] [ Details ]   |
+-------------------------------+
| [Main][Day 1][Day 2][+ Sub] > |  <-- Horizontal-only pill scroll
+-------------------------------+
| Day 2: Furano · 14/50  [Edit] |  <-- Toggles subchapter details
+-------------------------------+
|  Drop or choose photos (14/50)|
|        [ CHOOSE PHOTOS ]      |
+-------------------------------+
| 14 photos [Sort by time taken]|
| +---------------------------+ |
| | [01]  Photo Card          | |
| | Caption...                | |
| | [Set cover]   [↑] [↓] [x] | |
| +---------------------------+ |
+-------------------------------+
```

#### `Details & Sharing` Tab (Both Desktop & `390px` Mobile)
```text
1. CHAPTER DETAILS
   Title [ ... ] (counter when <= 15 chars left)
   Subtitle [ ... ]
   Country [ ... v ]   Category [ ... v ]   Date range [ ... v ]
   (Triggers sticky Save bar if modified)

2. SHARING & DOWNLOADS
   Visibility: [ Private | Link-only | On Profile v ]
   (Shows Profile Settings hint if On Profile & username unset)
   Downloads:  [ Everyone | Only me v ]
   Share link: [ Copy Link & QR Card ]

3. LINKED PLAN
   (If linked)
   Linked: Hokkaido Road Trip (7 days)  [ Open Plan ]
   Status: In sync / Out of sync -> [ Sync from Plan ]
   (If unlinked)
   [ Create Linked Plan ]  or  [ Link Existing Standalone Plan v ]

4. DANGER ZONE
   [ Delete Chapter ] -> inline confirm ("Deletes chapter & all photos")
```

---

## 5. Save & Sync State Design

### 5.1 Unified Save Rules (Zero Surprises)

| Action Category | Persistence Behavior | UI Feedback |
| :--- | :--- | :--- |
| **Atomic Media & List Ops** (Upload, Reorder, Set Cover, Delete Photo, Sort by Time, Add/Edit/Reorder/Delete Stop, Add/Delete Day, Add/Reorder/Delete Subchapter, Link/Unlink, Companion PIN) | **Immediate API mutation** (optimistic where safe, rollback on error). Destructive deletes (`Delete day`, `Delete stop`, `Delete subchapter`, `Delete plan/chapter`) always require an inline confirm. | Instant state update or inline toast/banner error. |
| **Photo Captions** (`PhotoManagerCard`) | **Auto-save on `onBlur` / `Enter`** (fast when captioning 20+ photos). | Existing per-card `Saving...` / `Saved` / `Could not save` label. |
| **Form Metadata** (Plan Title/Country/Dates; Active Day Title/Date/Summary/Stay/Transports; Chapter Title/Subtitle/Country/Category/Dates/Visibility/Downloads; Subchapter Title/Subtitle/City/Category/Dates/Visibility) | **Unified dirty-state Save Bar** (`Unsaved changes · [Discard] [Save]`) PLUS **Confirm Prompt on Day/Subchapter/Tab switch** (`Save & continue`, `Discard`, `Stay`). If `Save & continue` hits a validation error, stay on the current view and show the error. | Clear `Saved` / `Unsaved` pill in Workspace Bar + sticky bottom Save Bar while dirty + Confirm Prompt on switch + `beforeunload` browser prompt if leaving page with unsaved edits. |

### 5.2 Pure Client-Side Sync Status Computation (Zero DB Migrations Required)

We can compute exact `In sync` vs. `Sync needed` status on the fly without adding a single database column by comparing data already loaded in Plan Editor and Chapter Builder:

1. **Metadata Diff:**
   - `plan.title !== chapter.title`
   - `(plan.country ?? null) !== (chapter.country ?? null)`
   - `(plan.start_date ?? null) !== (chapter.event_date ?? null)`
   - `(plan.end_date ?? null) !== (chapter.end_date ?? null)`
2. **Day <-> Subchapter Diff (for linked days up to the 30-subchapter cap):**
   - Any day with `linked_subchapter_id === null` (when subchapter count < 30) -> **+1 subchapter to create**.
   - Any linked day whose `(day.title || "Day N") !== subchapter.title` or `day.plan_date !== subchapter.event_date` or `dayIndex !== subchapter.sort_order` -> **subchapter to update**.
3. **Sync Action UX:**
   - When `diffCount === 0`: show quiet `In sync` badge (still clickable to re-verify if desired, or disabled with tooltip `"Chapter matches plan"`).
   - When `diffCount > 0`: show warm sand **`Sync needed`** badge and button (`Sync with Chapter` in Plan Editor; `Sync from Plan` in Chapter Editor) with a 1-line summary (e.g., `"2 days renamed, 1 new day subchapter to create. Photos stay safe."`).
   - Clicking Sync flushes any unsaved Plan/Day edits first, executes `POST /api/plans/[id]/sync-chapter`, refreshes state, and updates badge to `In sync`.

### 5.3 Optional Future DB Enhancements (Not Required for Redesign)
- *Optional #1:* Add `synced_at timestamptz` on `trip_plans` only if we later want to display `"Last synced 2 hours ago"` across devices. Not needed for accurate `In sync / Sync needed` detection.
- *Optional #2:* Return `linked_plan_day_id` on `BuilderSubchapter` (already derivable via a lightweight 1-query lookup on `trip_plan_days` where `plan_id = linkedTripPlan.id` in `src/app/dashboard/chapters/[id]/page.tsx` with **zero schema changes**!). That immediately powers `Plan Day N ↗` badges on subchapter pills in Chapter Builder!

---

## 6. Zero-Loss Feature Parity Matrix

Every single existing capability is accounted for and preserved:

| Existing Feature | Current Location | New Location | Why It Is Better |
| :--- | :--- | :--- | :--- |
| Manual Plan creation | `PlansHub` -> `+ New Plan` modal | Unified Create Plan Modal (`Start manually` tab) | One entry point; zero duplicated linking/visibility fields. |
| BYO AI Plan creation (Convert chat + From scratch + Preview) | `PlansHub` -> `Import from AI` modal | Unified Create Plan Modal (`Import from AI` tab inside single `+ New Plan` CTA) | Zero Hub button clutter; shares exact chapter linking & visibility controls. |
| AI Import append/replace on existing plan | `TripPlanWorkspace` header button | Plan Editor `Itinerary` tab action + `Settings & Sharing` Tools | Sits right next to the days it imports into. |
| Option C Collapsible Overview + Day Sheet | `/dashboard/plans/[id]` (`TripPlanOptionCView`) | Unchanged on `/dashboard/plans/[id]` (View Plan) | Kept purely read-focused; View vs. Edit separation is sharper. |
| Per-day Night Area, Hotel/Stay, Map Link, Transport chips, `Copy from Day N-1` | Always-expanded block inside `ActiveDayEditor` | Collapsible `Stay & Transport` drawer inside Active Day Card (1-line summary when collapsed) | Saves ~400px vertical scroll on `390px` mobile while keeping details 1 tap away. |
| Stop timeline (time, title, address + Maps, duration, notes, rainy-day backup, reorder, edit, delete) | `TripStopTimeline` + Stop Modal | Plan Editor `Itinerary` tab (same timeline + Stop Modal, adding inline delete confirm) | Reached immediately on mobile; prevents accidental touch deletes. |
| Companion Access (Enable, PIN, Copy Link, Reset Link, `added_by`) | Bottom of `TripPlanWorkspace` (3-step error loop) | Plan Editor `Settings & Sharing` tab (1-step `Enable with PIN`) | Eliminates error loop and hides low-frequency settings from daily editing. |
| `Itinerary on chapter` (`Private` vs. `Show on chapter`) + owner `Itinerary` button on `/c/[shareToken]` | `PlansHub` modals + bottom of `TripPlanWorkspace` | Unified Create Plan Modal footer + Plan Editor `Settings & Sharing` tab | Grouped directly beneath the linked Photo Chapter card where it belongs. |
| 1-to-1 Linking (`Create & Link`, `ChapterSelect`, `Unlink`) | Mid-page link bar in `TripPlanWorkspace` & popover in `ChapterBuilder` | `Settings & Sharing` tab (Plans) & `Details & Sharing` tab (Chapters) + Create modals | Both sides now support linking at creation AND editing in the exact same tab slot. |
| Photo-safe `Sync with Chapter` / `Sync from Plan` + Auto Day Subchapters | Link bar in `TripPlanWorkspace`, `PlanViewClient` hero, `ChapterBuilder` header, plus redundant `Create Subchapter` | Workspace Bar live `In sync / Sync needed` pill + `Settings/Details` Sync card with diff preview | One obvious sync action with live status instead of 4 scattered buttons. |
| Chapter creation + Metadata (Title, Subtitle, Country, Category, Dates) | `/dashboard/chapters/new` draft page + top strip in `ChapterBuilder` | Create Chapter Modal on `/dashboard` + `Details & Sharing` tab (with inline Title/Subtitle preserved) | Eliminates phantom `"Untitled Chapter"` drafts and frees `390px` mobile viewport. |
| Visibility (`Private` / `Link-only` / `On Profile`) & Downloads (`Everyone` / `Only me`, server `403`) | 5-col metadata strip in `ChapterBuilder` | Create Chapter Modal + Chapter Editor `Details & Sharing` tab | Clean grouping of access controls; fixes subchapter `"On Profile"` label bug. |
| Subchapters (add, reorder, edit details, copy link, delete) + horizontal pill strip | Separate sidebar + stacked editor below Parent photos | Unified horizontal Section Switcher (`Main` / `Day 1` / `Day 2` / `+ Subchapter`) + collapsible `Subchapter details` | 1-tap switching on `390px` mobile; eliminates scrolling past parent dropzone. |
| Chronological batch uploads, HEIC conversion, `Sort by time taken`, Failed Upload Retry Queue, Visual Duplicate Modal (1:1 previews, lightbox, immediate actions) | `ParentPhotoWorkspace` & `SubchapterEditor` | Active Section in Chapter Editor `Photos` tab (unchanged logic, plus drag-and-drop fixed for subchapters!) | Reached immediately above the fold; full upload reliability preserved 100%. |
| Photo captions, Cover selection, Reorder, Delete | `PhotoManagerCard` | Active Section Photo Grid in `Photos` tab | Unchanged fast curation with drag-and-drop now working on subchapters too. |
| Share QR Card + Copy Link | `DashboardClient` + `ChapterBuilder` | Hub Card + Workspace Bar `Share` button + `Details & Sharing` tab | Always 1 tap away without cluttering the global top navbar. |
| Chapter Viewer (`/c/[shareToken]`, rotate-to-cinema, EXIF w/ shutter & optional GPS, ZIP download, guest notes & heart reactions, public itinerary drawer) | `ChapterViewer.tsx` + `ChapterItineraryModal.tsx` | **100% preserved untouched** | Viewer experience is already calm and well-tuned. |

---

## 7. Phased Implementation Plan (Safe, Incremental Passes on `dev`)

Breaking the redesign into **3 self-contained passes** lets us ship, verify at `390px` mobile and desktop, and avoid large risky refactors.

### Pass 1: Plan Editor & Save/Sync Hardening (Highest Pain Relief)
*Files:* `src/components/TripPlanWorkspace.tsx`, `src/app/dashboard/plans/[id]/page.tsx`, `src/app/dashboard/plans/[id]/PlanViewClient.tsx`, `src/app/dashboard/plans/[id]/edit/page.tsx`, `src/app/globals.css`.
- Split `TripPlanWorkspace` into the clean 2-tab layout (`Itinerary` vs. `Settings & Sharing`) with the Workspace Sub-Header (`← Plans`, save status, `In sync / Sync needed` pill, `View Plan`).
- Collapse `Stay & Transport` into a clean summary accordion inside `ActiveDayEditor`, collapsed by default on both mobile (`390px`) and desktop (auto-expanding when `Edit` or `Copy from Day N-1` is clicked).
- Replace separate `Save` + `Save day` buttons with a unified dirty-state sticky Save Bar + Confirm Prompt (`Save & continue`, `Discard`, `Stay`) on Day/Tab switch (fixing silent data loss!) and reset `PlanMetaEditor` cleanly on reload.
- Fix `CompanionAccessCard` to 1-step `Enable with PIN`, add inline delete confirmations for `Delete day` and `Delete stop`, and remove the redundant per-day `Create Subchapter` button.
- Add `?day=[dayId]` query param support on Plan View & Plan Editor, and compute live `In sync / Sync needed` diff client-side.
- Keep `PlanViewClient` focused on read-only Option C viewing (showing a quiet sync banner only if out of sync, instead of permanent mutation clutter).

### Pass 2: Chapter Editor Tabs, Section Switcher & Bug Fixes
*Files:* `src/app/dashboard/chapters/[id]/page.tsx`, `src/app/dashboard/chapters/[id]/ChapterBuilder.tsx`, `src/components/DateRangeSelect.tsx`, `src/app/globals.css`.
- Fix global top navbar in `ChapterBuilder` to strictly match `PlanDashboardHeader` (`hiplah` left; `ProfileMenu` + `WorkspaceMenu` right); move `← Chapters`, Save/Sync status, `Share`, and `View Chapter` into the Workspace Sub-Header.
- Split `ChapterBuilder` into 2 tabs: `Photos` (default) and `Details & Sharing`.
- Replace the stacked Parent + Subchapters layout in `Photos` with the unified horizontal Section Switcher (`Main` / `Day 1` / `Day 2` / `+ Subchapter`) and collapsible `Subchapter details` panel.
- Wire `trip_plan_days` mapping in `chapters/[id]/page.tsx` (zero schema change) to display `Plan Day N ↗` pills on linked subchapters and compute live `In sync / Sync needed` status.
- Unify parent + subchapter metadata saving under the sticky Save Bar + safe flush on switch; fix `DateRangeSelect`'s unconditional `onComplete` click-outside bug; fix subchapter photo drag-and-drop, `"Add a caption..."` placeholder, and subchapter `"On Profile"` -> `"Link-only"` label bug.

### Pass 3: Unified Creation Modals & Hub Parity
*Files:* `src/app/dashboard/plans/PlansHub.tsx`, `src/components/PlanAiImportModal.tsx` (extracted into shared `CreatePlanModal.tsx` + reusable AI import panel), `src/app/dashboard/DashboardClient.tsx`, `src/app/dashboard/page.tsx`, `src/app/dashboard/chapters/new/page.tsx`, `src/app/globals.css`.
- Merge `+ New Plan` and `Import from AI` into the unified Create Plan Modal (`Start manually` | `Import from AI` sharing one Photo Chapter linking + `Itinerary on chapter` footer) behind a single **`+ New Plan`** CTA in the Plans Hub header (keeping `Import from AI` inside Plan Editor for existing plans).
- Add a matching Create Chapter Modal directly on `/dashboard` (with optional link to an existing standalone Plan) so creators land immediately in a real saved chapter instead of an `"Untitled Chapter"` draft.
- Add Plan Hub card parity: show status pills (`PIN active`, `Shown on chapter`) and a quick `Copy Companion Link` action on Plan cards whenever companion access is enabled (mirroring `Copy link` on Chapter cards).

### Verification Checklist Per Pass
- Zero horizontal overflow at `390px` mobile width across every tab, modal, pill strip, and sticky bar.
- Keyboard navigation + `Escape` close on all modals/popovers; `beforeunload` warning when dirty.
- End-to-end test of: Manual Plan -> Linked Chapter -> Sync -> Upload HEIC + Duplicates + Retry -> Switch Day/Subchapter with unsaved edits -> Companion PIN 1-step enable -> `/plan/[planToken]` edit -> `/c/[shareToken]` public itinerary drawer.
- `npx tsc --noEmit`, `npm run lint`, and `npm run build` pass cleanly.
