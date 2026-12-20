import { computeBalancesAndSettlements } from "@/lib/financeMath";
import type {
  ExpenseEntry,
  ExpenseTrackerDetail,
  ExpenseTrackerMember,
  FxRatesResponse,
} from "@/lib/finance-types";
import type { PlanDetail } from "@/lib/plan-types";
import type { VaultDetail } from "@/lib/vault-types";

/* ==========================================================================
   Sample Boarding Pass & Hotel Voucher Inline SVG Tickets (Zero R2 / Auth)
   ========================================================================== */

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const SAMPLE_BOARDING_PASS_SVG = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 420" width="680" height="420">
  <rect width="680" height="420" fill="#faf8f3"/>
  <rect x="20" y="20" width="640" height="380" fill="#ffffff" stroke="#d8d2c5" stroke-width="2"/>
  <rect x="20" y="20" width="640" height="68" fill="#151515"/>
  <text x="44" y="54" fill="#d6c7a9" font-family="Georgia, serif" font-size="22" letter-spacing="1">SINGAPORE AIRLINES · BOARDING PASS</text>
  <text x="44" y="74" fill="#a8a399" font-family="Arial, sans-serif" font-size="11" letter-spacing="2">SAMPLE TICKET FOR HIPLAH VAULT PREVIEW</text>
  <text x="44" y="136" fill="#151515" font-family="Georgia, serif" font-size="44" font-weight="bold">SIN</text>
  <text x="152" y="132" fill="#8b8374" font-family="Arial, sans-serif" font-size="22">→</text>
  <text x="196" y="136" fill="#151515" font-family="Georgia, serif" font-size="44" font-weight="bold">KIX</text>
  <text x="44" y="160" fill="#5e5a52" font-family="Arial, sans-serif" font-size="13">Singapore Changi (T3)</text>
  <text x="196" y="160" fill="#5e5a52" font-family="Arial, sans-serif" font-size="13">Osaka Kansai (T1)</text>
  <line x1="44" y1="186" x2="430" y2="186" stroke="#e4dfd4" stroke-width="1"/>
  <text x="44" y="214" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">PASSENGER</text>
  <text x="44" y="236" fill="#151515" font-family="Arial, sans-serif" font-size="16" font-weight="bold">TAN / AVERY</text>
  <text x="230" y="214" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">FLIGHT</text>
  <text x="230" y="236" fill="#151515" font-family="Arial, sans-serif" font-size="16" font-weight="bold">SQ618</text>
  <text x="330" y="214" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">SEAT</text>
  <text x="330" y="236" fill="#151515" font-family="Arial, sans-serif" font-size="16" font-weight="bold">42K</text>
  <text x="44" y="282" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">DATE</text>
  <text x="44" y="304" fill="#151515" font-family="Arial, sans-serif" font-size="15" font-weight="bold">14 NOV 2026</text>
  <text x="180" y="282" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">DEPART</text>
  <text x="180" y="304" fill="#151515" font-family="Arial, sans-serif" font-size="15" font-weight="bold">01:25 SGT</text>
  <text x="300" y="282" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">CONFIRMATION</text>
  <text x="300" y="304" fill="#151515" font-family="monospace" font-size="16" font-weight="bold">DEMO7K2P</text>
  <rect x="464" y="114" width="164" height="164" fill="#ffffff" stroke="#151515" stroke-width="2"/>
  <rect x="478" y="128" width="40" height="40" fill="#151515"/>
  <rect x="486" y="136" width="24" height="24" fill="#ffffff"/>
  <rect x="492" y="142" width="12" height="12" fill="#151515"/>
  <rect x="574" y="128" width="40" height="40" fill="#151515"/>
  <rect x="582" y="136" width="24" height="24" fill="#ffffff"/>
  <rect x="588" y="142" width="12" height="12" fill="#151515"/>
  <rect x="478" y="224" width="40" height="40" fill="#151515"/>
  <rect x="486" y="232" width="24" height="24" fill="#ffffff"/>
  <rect x="492" y="238" width="12" height="12" fill="#151515"/>
  <rect x="530" y="134" width="12" height="12" fill="#151515"/>
  <rect x="548" y="152" width="14" height="14" fill="#151515"/>
  <rect x="528" y="178" width="20" height="12" fill="#151515"/>
  <rect x="556" y="178" width="14" height="26" fill="#151515"/>
  <rect x="584" y="182" width="26" height="14" fill="#151515"/>
  <rect x="532" y="204" width="14" height="26" fill="#151515"/>
  <rect x="560" y="218" width="22" height="16" fill="#151515"/>
  <rect x="592" y="210" width="18" height="20" fill="#151515"/>
  <rect x="532" y="246" width="28" height="14" fill="#151515"/>
  <rect x="572" y="244" width="38" height="16" fill="#151515"/>
  <text x="546" y="302" text-anchor="middle" fill="#5e5a52" font-family="monospace" font-size="12">SCAN AT GATE</text>
  <line x1="44" y1="340" x2="636" y2="340" stroke="#e4dfd4" stroke-dasharray="6 4"/>
  <text x="44" y="372" fill="#777167" font-family="Arial, sans-serif" font-size="12">Baggage: 25 kg checked · 7 kg cabin · Boarding Group 3</text>
</svg>
`);

const SAMPLE_HOTEL_VOUCHER_SVG = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 420" width="680" height="420">
  <rect width="680" height="420" fill="#faf8f3"/>
  <rect x="20" y="20" width="640" height="380" fill="#ffffff" stroke="#d8d2c5" stroke-width="2"/>
  <rect x="20" y="20" width="640" height="68" fill="#151515"/>
  <text x="44" y="54" fill="#d6c7a9" font-family="Georgia, serif" font-size="22" letter-spacing="1">HOTEL CONFIRMATION VOUCHER</text>
  <text x="44" y="74" fill="#a8a399" font-family="Arial, sans-serif" font-size="11" letter-spacing="2">SAMPLE BOOKING FOR HIPLAH VAULT PREVIEW</text>
  <text x="44" y="132" fill="#151515" font-family="Georgia, serif" font-size="28" font-weight="bold">The Thousand Kyoto</text>
  <text x="44" y="158" fill="#5e5a52" font-family="Arial, sans-serif" font-size="14">570 Higashishiokojicho, Shimogyo Ward, Kyoto 600-8216</text>
  <text x="44" y="180" fill="#3a3630" font-family="Arial, sans-serif" font-size="14">〒600-8216 京都府京都市下京区東塩小路町570</text>
  <line x1="44" y1="204" x2="636" y2="204" stroke="#e4dfd4" stroke-width="1"/>
  <text x="44" y="236" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">CHECK-IN</text>
  <text x="44" y="258" fill="#151515" font-family="Arial, sans-serif" font-size="16" font-weight="bold">14 Nov 2026 · 15:00</text>
  <text x="260" y="236" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">CHECK-OUT</text>
  <text x="260" y="258" fill="#151515" font-family="Arial, sans-serif" font-size="16" font-weight="bold">17 Nov 2026 · 12:00</text>
  <text x="480" y="236" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">CONFIRMATION</text>
  <text x="480" y="258" fill="#151515" font-family="monospace" font-size="17" font-weight="bold">DEMO9M4Q</text>
  <text x="44" y="308" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">ROOM TYPE</text>
  <text x="44" y="330" fill="#151515" font-family="Arial, sans-serif" font-size="15">Premier Twin · Breakfast Included · 3 Nights</text>
  <text x="44" y="368" fill="#2e6b4a" font-family="Arial, sans-serif" font-size="13" font-weight="bold">Free cancellation until 11 Nov 2026 (23:59 JST)</text>
</svg>
`);

const SAMPLE_RAIL_PASS_SVG = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 420" width="680" height="420">
  <rect width="680" height="420" fill="#faf8f3"/>
  <rect x="20" y="20" width="640" height="380" fill="#ffffff" stroke="#d8d2c5" stroke-width="2"/>
  <rect x="20" y="20" width="640" height="68" fill="#151515"/>
  <text x="44" y="54" fill="#d6c7a9" font-family="Georgia, serif" font-size="22" letter-spacing="1">JR WEST · HARUKA EXPRESS E-TICKET</text>
  <text x="44" y="74" fill="#a8a399" font-family="Arial, sans-serif" font-size="11" letter-spacing="2">SAMPLE RAIL TICKET FOR HIPLAH VAULT PREVIEW</text>
  <text x="44" y="138" fill="#151515" font-family="Georgia, serif" font-size="32" font-weight="bold">Kansai Airport → Kyoto</text>
  <text x="44" y="168" fill="#5e5a52" font-family="Arial, sans-serif" font-size="14">14 Nov 2026 · 10:16 JST · Car 4 · Seats 6A, 6B, 6C</text>
  <text x="44" y="220" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">PICKUP CODE</text>
  <text x="44" y="246" fill="#151515" font-family="monospace" font-size="22" font-weight="bold">JRW84210</text>
  <text x="44" y="300" fill="#5e5a52" font-family="Arial, sans-serif" font-size="13">Redeem at JR West green ticket machine at Kansai-Airport Station Gate B.</text>
</svg>
`);

export const DEMO_ATTACHMENT_URLS: Record<string, string> = {
  "demo-att-flight": SAMPLE_BOARDING_PASS_SVG,
  "demo-att-hotel": SAMPLE_HOTEL_VOUCHER_SVG,
  "demo-att-rail": SAMPLE_RAIL_PASS_SVG,
};

/* ==========================================================================
   1. Sample hiplah Plan (Kyoto & Osaka Autumn Trip)
   ========================================================================== */

export const DEMO_PLAN_DETAIL: PlanDetail = {
  plan: {
    id: "demo-plan-kyoto",
    owner_id: "demo-owner",
    chapter_id: null,
    title: "Kyoto & Osaka Autumn Trip",
    country: "Japan",
    start_date: "2026-11-14",
    end_date: "2026-11-18",
    share_token: "demo-plan-token",
    show_on_chapter: false,
    companion_enabled: false,
    pin_version: 1,
    has_pin: false,
    created_at: "2026-10-01T08:00:00.000Z",
    updated_at: "2026-10-18T10:00:00.000Z",
    linked_chapter: null,
  },
  days: [
    {
      id: "demo-day-1",
      plan_id: "demo-plan-kyoto",
      day_number: 1,
      plan_date: "2026-11-14",
      title: "Arrival in Kyoto & Higashiyama Dusk",
      summary:
        "Land at KIX, take Haruka Express to Kyoto Station, drop bags, and walk Higashiyama at golden hour.",
      night_area: "Kyoto Station",
      stay_name: "The Thousand Kyoto",
      stay_map_url: "https://maps.google.com/?q=The+Thousand+Kyoto",
      transports: ["Flight SQ618 (SIN -> KIX)", "Haruka Express (75 min)"],
      linked_subchapter_id: null,
      sort_order: 0,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
      linked_subchapter: null,
    },
    {
      id: "demo-day-2",
      plan_id: "demo-plan-kyoto",
      day_number: 2,
      plan_date: "2026-11-15",
      title: "Arashiyama Bamboo & Philosopher's Path",
      summary:
        "Early morning river walk before tour buses arrive, matcha break, and autumn foliage along Nanzen-ji.",
      night_area: "Kyoto Station",
      stay_name: "The Thousand Kyoto",
      stay_map_url: "https://maps.google.com/?q=The+Thousand+Kyoto",
      transports: ["JR Sagano Line (17 min)", "Kyoto Subway"],
      linked_subchapter_id: null,
      sort_order: 1,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
      linked_subchapter: null,
    },
    {
      id: "demo-day-3",
      plan_id: "demo-plan-kyoto",
      day_number: 3,
      plan_date: "2026-11-16",
      title: "Nishiki Market, Uji Matcha & Night Illumination",
      summary:
        "Morning market tasting, afternoon JR ride to Uji tea street, and autumn evening illumination at Kiyomizu-dera.",
      night_area: "Kyoto Station",
      stay_name: "The Thousand Kyoto",
      stay_map_url: "https://maps.google.com/?q=The+Thousand+Kyoto",
      transports: ["JR Nara Line to Uji (21 min rapid)"],
      linked_subchapter_id: null,
      sort_order: 2,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
      linked_subchapter: null,
    },
    {
      id: "demo-day-4",
      plan_id: "demo-plan-kyoto",
      day_number: 4,
      plan_date: "2026-11-17",
      title: "Kyoto to Osaka & Dotonbori Evening",
      summary:
        "Check out at noon, short train ride into Osaka, coffee in Nakazakicho, and street food along the canal.",
      night_area: "Namba, Osaka",
      stay_name: "Cross Hotel Osaka",
      stay_map_url: "https://maps.google.com/?q=Cross+Hotel+Osaka",
      transports: ["JR Special Rapid (29 min)", "Midosuji Line to Namba"],
      linked_subchapter_id: null,
      sort_order: 3,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
      linked_subchapter: null,
    },
    {
      id: "demo-day-5",
      plan_id: "demo-plan-kyoto",
      day_number: 5,
      plan_date: "2026-11-18",
      title: "Kuromon Morning & Flight Home",
      summary:
        "Last coffee and souvenir stop in Namba before catching the Nankai Rapi:t back to KIX.",
      night_area: null,
      stay_name: null,
      stay_map_url: null,
      transports: ["Nankai Rapi:t Express Namba -> KIX (38 min)"],
      linked_subchapter_id: null,
      sort_order: 4,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
      linked_subchapter: null,
    },
  ],
  stops: [
    {
      id: "demo-stop-1",
      day_id: "demo-day-1",
      plan_id: "demo-plan-kyoto",
      sort_order: 0,
      start_time: "08:55",
      title: "Arrive at Kansai International Airport (KIX)",
      address: "Kansai International Airport Terminal 1, Osaka",
      map_url: "https://maps.google.com/?q=Kansai+International+Airport",
      drive_duration: "75 min train to Kyoto",
      notes: "Pick up ICOCA cards and redeem Haruka tickets at JR West green kiosk.",
      backup_option: "Airport Limousine Bus to Kyoto Station Hachijo Exit if train is delayed.",
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-2",
      day_id: "demo-day-1",
      plan_id: "demo-plan-kyoto",
      sort_order: 1,
      start_time: "12:00",
      title: "Bag drop & Ramen lunch near Kyoto Station",
      address: "570 Higashishiokojicho, Shimogyo Ward, Kyoto",
      map_url: "https://maps.google.com/?q=The+Thousand+Kyoto",
      drive_duration: "2 min walk from Central Exit",
      notes: "Leave luggage with bell desk; check-in opens at 15:00.",
      backup_option: "Kyoto Ramen Koji on 10F of Kyoto Station.",
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-3",
      day_id: "demo-day-1",
      plan_id: "demo-plan-kyoto",
      sort_order: 2,
      start_time: "16:30",
      title: "Ninenzaka & Gion Lantern Walk",
      address: "Higashiyama Ward, Kyoto",
      map_url: "https://maps.google.com/?q=Ninenzaka+Kyoto",
      drive_duration: "15 min taxi",
      notes: "Best light right around sunset; end with obanzai dinner in Pontocho Alley.",
      backup_option: "Indoor craft coffee at Weekenders Coffee if raining.",
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-4",
      day_id: "demo-day-2",
      plan_id: "demo-plan-kyoto",
      sort_order: 0,
      start_time: "07:15",
      title: "Arashiyama Bamboo Grove & Katsura River",
      address: "Arashiyama, Ukyo Ward, Kyoto",
      map_url: "https://maps.google.com/?q=Arashiyama+Bamboo+Grove",
      drive_duration: "17 min JR train",
      notes: "Arrive before 08:00 for quiet frames; stop at % Arabica by the river.",
      backup_option: "Otagi Nenbutsu-ji temple further up the hill.",
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-5",
      day_id: "demo-day-2",
      plan_id: "demo-plan-kyoto",
      sort_order: 1,
      start_time: "13:30",
      title: "Nanzen-ji Aqueduct & Philosopher's Path",
      address: "Nanzenji Fukuchicho, Sakyo Ward, Kyoto",
      map_url: "https://maps.google.com/?q=Nanzenji+Temple+Kyoto",
      drive_duration: "35 min subway",
      notes: "Peak red maple leaves around Eikan-do garden.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-6",
      day_id: "demo-day-3",
      plan_id: "demo-plan-kyoto",
      sort_order: 0,
      start_time: "09:30",
      title: "Nishiki Market Grazing",
      address: "Nishiki Market, Nakagyo Ward, Kyoto",
      map_url: "https://maps.google.com/?q=Nishiki+Market+Kyoto",
      drive_duration: "12 min subway",
      notes: "Try yuba sashimi, tamagoyaki, and roasted chestnuts.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-7",
      day_id: "demo-day-3",
      plan_id: "demo-plan-kyoto",
      sort_order: 1,
      start_time: "18:00",
      title: "Kiyomizu-dera Autumn Night Illumination",
      address: "1-294 Kiyomizu, Higashiyama Ward, Kyoto",
      map_url: "https://maps.google.com/?q=Kiyomizu-dera+Kyoto",
      drive_duration: "15 min taxi",
      notes: "Timed entry tickets stored in hiplah Vault.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-8",
      day_id: "demo-day-4",
      plan_id: "demo-plan-kyoto",
      sort_order: 0,
      start_time: "13:00",
      title: "Train to Osaka & Check-in",
      address: "2-5-15 Shinsaibashisuji, Chuo Ward, Osaka",
      map_url: "https://maps.google.com/?q=Cross+Hotel+Osaka",
      drive_duration: "45 min door-to-door",
      notes: "Right off Midosuji Boulevard, 3 min walk to Dotonbori.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-9",
      day_id: "demo-day-4",
      plan_id: "demo-plan-kyoto",
      sort_order: 1,
      start_time: "19:00",
      title: "Dotonbori & Hozenji Yokocho Dinner",
      address: "1-2-16 Namba, Chuo Ward, Osaka",
      map_url: "https://maps.google.com/?q=Hozenji+Yokocho+Osaka",
      drive_duration: "6 min walk",
      notes: "Okonomiyaki and kushikatsu in the stone-paved lantern alley.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-10",
      day_id: "demo-day-5",
      plan_id: "demo-plan-kyoto",
      sort_order: 0,
      start_time: "11:30",
      title: "Nankai Rapi:t Express to Kansai Airport",
      address: "Nankai Namba Station, Osaka",
      map_url: "https://maps.google.com/?q=Nankai+Namba+Station",
      drive_duration: "38 min express",
      notes: "Depart for afternoon flight back to Singapore.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
  ],
  unlinkedChapters: [],
};

/* ==========================================================================
   2. Sample hiplah Finance (Expense Tracker + Static FX Rates)
   ========================================================================== */

export const DEMO_FX_RATES: FxRatesResponse = {
  base: "USD",
  updatedAt: "2026-11-14T00:00:00.000Z",
  attribution: "Sample FX Rates",
  rates: {
    USD: 1,
    SGD: 1.33,
    JPY: 151.2,
    MYR: 4.38,
    EUR: 0.92,
    GBP: 0.78,
    AUD: 1.52,
    KRW: 1385,
    THB: 34.6,
    TWD: 32.1,
    HKD: 7.78,
    CNY: 7.22,
  },
};

const DEMO_MEMBERS: ExpenseTrackerMember[] = [
  {
    id: "demo-m-avery",
    tracker_id: "demo-fin-kyoto",
    name: "Avery",
    sort_order: 0,
    created_at: "2026-10-01T08:00:00.000Z",
  },
  {
    id: "demo-m-min",
    tracker_id: "demo-fin-kyoto",
    name: "Min",
    sort_order: 1,
    created_at: "2026-10-01T08:00:00.000Z",
  },
  {
    id: "demo-m-kai",
    tracker_id: "demo-fin-kyoto",
    name: "Kai",
    sort_order: 2,
    created_at: "2026-10-01T08:00:00.000Z",
  },
];

const DEMO_ENTRIES: ExpenseEntry[] = [
  {
    id: "demo-exp-1",
    tracker_id: "demo-fin-kyoto",
    client_tx_id: "demo-tx-1",
    entry_type: "expense",
    plan_day_id: "demo-day-1",
    title: "The Thousand Kyoto (3 nights)",
    category: "Stay",
    amount_minor: 132000,
    currency: "JPY",
    fx_rate: 0.0088,
    base_amount_minor: 116160,
    paid_by_member_id: "demo-m-avery",
    split_type: "equal",
    expense_date: "2026-11-14",
    notes: "Pushed from hiplah Vault · Shared room booking",
    added_by: "Avery",
    created_at: "2026-11-14T06:00:00.000Z",
    updated_at: "2026-11-14T06:00:00.000Z",
    splits: [
      { id: "s1", entry_id: "demo-exp-1", member_id: "demo-m-avery", share_value: 1, amount_minor: 44000, base_amount_minor: 38720 },
      { id: "s2", entry_id: "demo-exp-1", member_id: "demo-m-min", share_value: 1, amount_minor: 44000, base_amount_minor: 38720 },
      { id: "s3", entry_id: "demo-exp-1", member_id: "demo-m-kai", share_value: 1, amount_minor: 44000, base_amount_minor: 38720 },
    ],
  },
  {
    id: "demo-exp-2",
    tracker_id: "demo-fin-kyoto",
    client_tx_id: "demo-tx-2",
    entry_type: "expense",
    plan_day_id: "demo-day-1",
    title: "Haruka Express KIX -> Kyoto (3 pax)",
    category: "Transport",
    amount_minor: 6600,
    currency: "JPY",
    fx_rate: 0.0088,
    base_amount_minor: 5808,
    paid_by_member_id: "demo-m-min",
    split_type: "equal",
    expense_date: "2026-11-14",
    notes: "JR West tourist ticket",
    added_by: "Min",
    created_at: "2026-11-14T09:30:00.000Z",
    updated_at: "2026-11-14T09:30:00.000Z",
    splits: [
      { id: "s4", entry_id: "demo-exp-2", member_id: "demo-m-avery", share_value: 1, amount_minor: 2200, base_amount_minor: 1936 },
      { id: "s5", entry_id: "demo-exp-2", member_id: "demo-m-min", share_value: 1, amount_minor: 2200, base_amount_minor: 1936 },
      { id: "s6", entry_id: "demo-exp-2", member_id: "demo-m-kai", share_value: 1, amount_minor: 2200, base_amount_minor: 1936 },
    ],
  },
  {
    id: "demo-exp-3",
    tracker_id: "demo-fin-kyoto",
    client_tx_id: "demo-tx-3",
    entry_type: "expense",
    plan_day_id: "demo-day-1",
    title: "Pontocho Obanzai Dinner",
    category: "Food",
    amount_minor: 16800,
    currency: "JPY",
    fx_rate: 0.0088,
    base_amount_minor: 14784,
    paid_by_member_id: "demo-m-kai",
    split_type: "equal",
    expense_date: "2026-11-14",
    notes: "Shared plates & sake",
    added_by: "Kai",
    created_at: "2026-11-14T19:45:00.000Z",
    updated_at: "2026-11-14T19:45:00.000Z",
    splits: [
      { id: "s7", entry_id: "demo-exp-3", member_id: "demo-m-avery", share_value: 1, amount_minor: 5600, base_amount_minor: 4928 },
      { id: "s8", entry_id: "demo-exp-3", member_id: "demo-m-min", share_value: 1, amount_minor: 5600, base_amount_minor: 4928 },
      { id: "s9", entry_id: "demo-exp-3", member_id: "demo-m-kai", share_value: 1, amount_minor: 5600, base_amount_minor: 4928 },
    ],
  },
  {
    id: "demo-exp-4",
    tracker_id: "demo-fin-kyoto",
    client_tx_id: "demo-tx-4",
    entry_type: "expense",
    plan_day_id: "demo-day-3",
    title: "Kiyomizu-dera Night Illumination Tickets",
    category: "Activities",
    amount_minor: 2400,
    currency: "JPY",
    fx_rate: 0.0088,
    base_amount_minor: 2112,
    paid_by_member_id: "demo-m-min",
    split_type: "equal",
    expense_date: "2026-11-16",
    notes: "Timed autumn entry",
    added_by: "Avery",
    created_at: "2026-11-16T17:15:00.000Z",
    updated_at: "2026-11-16T17:15:00.000Z",
    splits: [
      { id: "s10", entry_id: "demo-exp-4", member_id: "demo-m-avery", share_value: 1, amount_minor: 800, base_amount_minor: 704 },
      { id: "s11", entry_id: "demo-exp-4", member_id: "demo-m-min", share_value: 1, amount_minor: 800, base_amount_minor: 704 },
      { id: "s12", entry_id: "demo-exp-4", member_id: "demo-m-kai", share_value: 1, amount_minor: 800, base_amount_minor: 704 },
    ],
  },
  {
    id: "demo-exp-5",
    tracker_id: "demo-fin-kyoto",
    client_tx_id: "demo-tx-5",
    entry_type: "expense",
    plan_day_id: "demo-day-4",
    title: "Hozenji Yokocho Okonomiyaki",
    category: "Food",
    amount_minor: 9450,
    currency: "JPY",
    fx_rate: 0.0088,
    base_amount_minor: 8316,
    paid_by_member_id: "demo-m-avery",
    split_type: "equal",
    expense_date: "2026-11-17",
    notes: "Dinner in Namba",
    added_by: "Avery",
    created_at: "2026-11-17T20:10:00.000Z",
    updated_at: "2026-11-17T20:10:00.000Z",
    splits: [
      { id: "s13", entry_id: "demo-exp-5", member_id: "demo-m-avery", share_value: 1, amount_minor: 3150, base_amount_minor: 2772 },
      { id: "s14", entry_id: "demo-exp-5", member_id: "demo-m-min", share_value: 1, amount_minor: 3150, base_amount_minor: 2772 },
      { id: "s15", entry_id: "demo-exp-5", member_id: "demo-m-kai", share_value: 1, amount_minor: 3150, base_amount_minor: 2772 },
    ],
  },
];

const demoCalc = computeBalancesAndSettlements(
  DEMO_MEMBERS.map((m) => m.id),
  DEMO_ENTRIES,
);

export const DEMO_FINANCE_DETAIL: ExpenseTrackerDetail = {
  tracker: {
    id: "demo-fin-kyoto",
    owner_id: "demo-owner",
    title: "Kyoto & Osaka Autumn Trip",
    base_currency: "SGD",
    fx_rates: { JPY: 0.0088 },
    plan_id: "demo-plan-kyoto",
    chapter_id: null,
    share_token: "demo-fin-token",
    companion_enabled: false,
    created_at: "2026-10-01T08:00:00.000Z",
    updated_at: "2026-11-17T20:10:00.000Z",
  },
  members: DEMO_MEMBERS,
  entries: DEMO_ENTRIES,
  linked_plan: {
    id: "demo-plan-kyoto",
    title: "Kyoto & Osaka Autumn Trip",
    country: "Japan",
    start_date: "2026-11-14",
    end_date: "2026-11-18",
    chapter_id: null,
  },
  linked_chapter: null,
  plan_days: DEMO_PLAN_DETAIL.days.map((d) => ({
    id: d.id,
    day_number: d.day_number,
    plan_date: d.plan_date,
    title: d.title,
    sort_order: d.sort_order,
  })),
  balances: demoCalc.balances,
  settlements: demoCalc.settlements,
  total_spent_minor: demoCalc.totalSpentMinor,
};

/* ==========================================================================
   3. Sample hiplah Vault (At-the-Counter Bookings + Taxi Card + Tickets)
   ========================================================================== */

export const DEMO_VAULT_DETAIL: VaultDetail = {
  id: "demo-vault-kyoto",
  owner_id: "demo-owner",
  title: "Kyoto & Osaka Autumn Trip",
  country: "Japan",
  start_date: "2026-11-14",
  end_date: "2026-11-18",
  plan_id: "demo-plan-kyoto",
  finance_tracker_id: "demo-fin-kyoto",
  chapter_id: null,
  share_token: "demo-vault-token",
  companion_enabled: true,
  pin_version: 1,
  created_at: "2026-10-01T08:00:00.000Z",
  updated_at: "2026-10-20T08:00:00.000Z",
  linked_plan: {
    id: "demo-plan-kyoto",
    title: "Kyoto & Osaka Autumn Trip",
    country: "Japan",
    start_date: "2026-11-14",
    end_date: "2026-11-18",
  },
  linked_finance: {
    id: "demo-fin-kyoto",
    title: "Kyoto & Osaka Autumn Trip",
    base_currency: "SGD",
  },
  linked_chapter: null,
  bookings: [
    {
      id: "demo-bk-flight",
      vault_id: "demo-vault-kyoto",
      category: "flight",
      title: "Flight SQ618 · SIN -> KIX",
      provider: "Singapore Airlines",
      confirmation_code: "DEMO7K2P",
      status: "confirmed",
      visibility: "personal",
      start_at: "2026-11-14T01:25:00+08:00",
      end_at: "2026-11-14T08:55:00+09:00",
      timezone: "Asia/Singapore",
      end_timezone: "Asia/Tokyo",
      all_day: false,
      location_name: "Changi Airport T3 -> Kansai Airport T1",
      address: "65 Airport Blvd, Terminal 3, Singapore 819663",
      local_address: null,
      map_url: "https://maps.google.com/?q=Changi+Airport+Terminal+3",
      free_cancel_until: null,
      amount_minor: 68400,
      currency: "SGD",
      notes: "Online check-in opens 48h prior. Seat 42K window selected.",
      details_json: {
        flight_number: "SQ618",
        terminal: "Departure T3 · Arrival T1",
        baggage: "25 kg checked · 7 kg cabin",
        cabin_class: "Economy Standard",
      },
      pushed_plan_stop_id: "demo-stop-1",
      pushed_finance_entry_id: null,
      source_type: "manual",
      source_ref: null,
      sort_order: 0,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
      attachments: [
        {
          id: "demo-att-flight",
          booking_id: "demo-bk-flight",
          vault_id: "demo-vault-kyoto",
          original_filename: "SQ618-Boarding-Pass-Sample.png",
          mime_type: "image/png",
          file_size_bytes: 4200,
          file_hash: null,
          is_primary: true,
          created_at: "2026-10-01T08:00:00.000Z",
        },
      ],
    },
    {
      id: "demo-bk-rail",
      vault_id: "demo-vault-kyoto",
      category: "train_ferry",
      title: "Haruka Express · KIX -> Kyoto Station",
      provider: "JR West",
      confirmation_code: "JRW84210",
      status: "confirmed",
      visibility: "shared",
      start_at: "2026-11-14T10:16:00+09:00",
      end_at: "2026-11-14T11:31:00+09:00",
      timezone: "Asia/Tokyo",
      end_timezone: "Asia/Tokyo",
      all_day: false,
      location_name: "Kansai-Airport Station Gate B",
      address: "1 Senshukukonaka, Tajiri, Osaka 549-0011",
      local_address: "関西空港駅 JR西日本 みどりの券売機",
      map_url: "https://maps.google.com/?q=Kansai+Airport+Station",
      free_cancel_until: null,
      amount_minor: 6600,
      currency: "JPY",
      notes: "3 reserved seats in Car 4 (6A, 6B, 6C). Scan QR at green ticket machine.",
      details_json: {
        coach: "Car 4 · Seats 6A, 6B, 6C",
        duration: "75 min direct",
      },
      pushed_plan_stop_id: null,
      pushed_finance_entry_id: "demo-exp-2",
      source_type: "manual",
      source_ref: null,
      sort_order: 1,
      created_at: "2026-10-01T08:05:00.000Z",
      updated_at: "2026-10-01T08:05:00.000Z",
      attachments: [
        {
          id: "demo-att-rail",
          booking_id: "demo-bk-rail",
          vault_id: "demo-vault-kyoto",
          original_filename: "Haruka-Express-Sample.png",
          mime_type: "image/png",
          file_size_bytes: 3100,
          file_hash: null,
          is_primary: true,
          created_at: "2026-10-01T08:05:00.000Z",
        },
      ],
    },
    {
      id: "demo-bk-hotel",
      vault_id: "demo-vault-kyoto",
      category: "hotel",
      title: "The Thousand Kyoto (3 Nights)",
      provider: "Booking.com",
      confirmation_code: "DEMO9M4Q",
      status: "confirmed",
      visibility: "shared",
      start_at: "2026-11-14T15:00:00+09:00",
      end_at: "2026-11-17T12:00:00+09:00",
      timezone: "Asia/Tokyo",
      end_timezone: "Asia/Tokyo",
      all_day: false,
      location_name: "The Thousand Kyoto",
      address: "570 Higashishiokojicho, Shimogyo Ward, Kyoto 600-8216",
      local_address:
        "ザ・サウザンド京都\n〒600-8216 京都府京都市下京区東塩小路町570\n京都駅 中央口より徒歩2分",
      map_url: "https://maps.google.com/?q=The+Thousand+Kyoto",
      free_cancel_until: "2026-12-28T23:59:00+09:00",
      amount_minor: 132000,
      currency: "JPY",
      notes: "Premier Twin with breakfast included. Kyoto city accommodation tax payable at front desk.",
      details_json: {
        room_type: "Premier Twin · Non-smoking",
        breakfast_included: "Included daily (07:00 - 10:00)",
        check_in_window: "15:00 check-in · 12:00 check-out",
      },
      pushed_plan_stop_id: "demo-stop-2",
      pushed_finance_entry_id: "demo-exp-1",
      source_type: "ai_import",
      source_ref: null,
      sort_order: 2,
      created_at: "2026-10-01T08:10:00.000Z",
      updated_at: "2026-10-01T08:10:00.000Z",
      attachments: [
        {
          id: "demo-att-hotel",
          booking_id: "demo-bk-hotel",
          vault_id: "demo-vault-kyoto",
          original_filename: "Thousand-Kyoto-Voucher-Sample.png",
          mime_type: "image/png",
          file_size_bytes: 3600,
          file_hash: null,
          is_primary: true,
          created_at: "2026-10-01T08:10:00.000Z",
        },
      ],
    },
    {
      id: "demo-bk-ticket",
      vault_id: "demo-vault-kyoto",
      category: "ticket",
      title: "Kiyomizu-dera Autumn Night Illumination",
      provider: "Klook",
      confirmation_code: "KLOOK519A",
      status: "confirmed",
      visibility: "shared",
      start_at: "2026-11-16T18:00:00+09:00",
      end_at: "2026-11-16T20:00:00+09:00",
      timezone: "Asia/Tokyo",
      end_timezone: "Asia/Tokyo",
      all_day: false,
      location_name: "Kiyomizu-dera Main Gate",
      address: "1-294 Kiyomizu, Higashiyama Ward, Kyoto 605-0862",
      local_address: "清水寺\n〒605-0862 京都府京都市東山区清水1丁目294",
      map_url: "https://maps.google.com/?q=Kiyomizu-dera+Kyoto",
      free_cancel_until: null,
      amount_minor: 2400,
      currency: "JPY",
      notes: "Enter through Niomon Gate. Tripods are not permitted during night viewing.",
      details_json: {
        guests_count: "3 Adults",
        entry_window: "18:00 - 18:30 JST",
      },
      pushed_plan_stop_id: "demo-stop-7",
      pushed_finance_entry_id: "demo-exp-4",
      source_type: "manual",
      source_ref: null,
      sort_order: 3,
      created_at: "2026-10-01T08:15:00.000Z",
      updated_at: "2026-10-01T08:15:00.000Z",
      attachments: [],
    },
    {
      id: "demo-bk-insurance",
      vault_id: "demo-vault-kyoto",
      category: "insurance",
      title: "Travel Protection Policy (Avery)",
      provider: "Chubb Travel",
      confirmation_code: "POL-DEMO-8821",
      status: "confirmed",
      visibility: "personal",
      start_at: "2026-11-14T00:00:00+08:00",
      end_at: "2026-11-18T23:59:00+08:00",
      timezone: "Asia/Singapore",
      end_timezone: "Asia/Singapore",
      all_day: true,
      location_name: "24h Emergency Assistance",
      address: null,
      local_address: null,
      map_url: null,
      free_cancel_until: null,
      amount_minor: 4800,
      currency: "SGD",
      notes: "Personal policy only - hidden from shared companion Vault views.",
      details_json: {
        emergency_phone: "+65 6000 0000 (Sample)",
        coverage_summary: "Medical + Trip Delay + Baggage",
      },
      pushed_plan_stop_id: null,
      pushed_finance_entry_id: null,
      source_type: "manual",
      source_ref: null,
      sort_order: 4,
      created_at: "2026-10-01T08:20:00.000Z",
      updated_at: "2026-10-01T08:20:00.000Z",
      attachments: [],
    },
  ],
};
