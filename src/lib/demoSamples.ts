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
   Sample Boarding Pass, Stay & SkyBus Inline SVG Tickets (Zero R2 / Auth)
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
  <text x="196" y="136" fill="#151515" font-family="Georgia, serif" font-size="44" font-weight="bold">MEL</text>
  <text x="44" y="160" fill="#5e5a52" font-family="Arial, sans-serif" font-size="13">Singapore Changi (T3)</text>
  <text x="196" y="160" fill="#5e5a52" font-family="Arial, sans-serif" font-size="13">Melbourne Airport (T2)</text>
  <line x1="44" y1="186" x2="430" y2="186" stroke="#e4dfd4" stroke-width="1"/>
  <text x="44" y="214" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">PASSENGER</text>
  <text x="44" y="236" fill="#151515" font-family="Arial, sans-serif" font-size="16" font-weight="bold">DEMO / MAYA</text>
  <text x="230" y="214" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">FLIGHT</text>
  <text x="230" y="236" fill="#151515" font-family="Arial, sans-serif" font-size="16" font-weight="bold">SQ237</text>
  <text x="330" y="214" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">SEAT</text>
  <text x="330" y="236" fill="#151515" font-family="Arial, sans-serif" font-size="16" font-weight="bold">42K</text>
  <text x="44" y="282" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">DATE</text>
  <text x="44" y="304" fill="#151515" font-family="Arial, sans-serif" font-size="15" font-weight="bold">12 NOV 2026</text>
  <text x="180" y="282" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">DEPART</text>
  <text x="180" y="304" fill="#151515" font-family="Arial, sans-serif" font-size="15" font-weight="bold">00:25 SGT</text>
  <text x="300" y="282" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">CONFIRMATION</text>
  <text x="300" y="304" fill="#151515" font-family="monospace" font-size="16" font-weight="bold">HP8M2K</text>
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

const SAMPLE_STAY_VOUCHER_SVG = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 420" width="680" height="420">
  <rect width="680" height="420" fill="#faf8f3"/>
  <rect x="20" y="20" width="640" height="380" fill="#ffffff" stroke="#d8d2c5" stroke-width="2"/>
  <rect x="20" y="20" width="640" height="68" fill="#151515"/>
  <text x="44" y="54" fill="#d6c7a9" font-family="Georgia, serif" font-size="22" letter-spacing="1">STAY CONFIRMATION VOUCHER</text>
  <text x="44" y="74" fill="#a8a399" font-family="Arial, sans-serif" font-size="11" letter-spacing="2">SAMPLE BOOKING FOR HIPLAH VAULT PREVIEW</text>
  <text x="44" y="132" fill="#151515" font-family="Georgia, serif" font-size="28" font-weight="bold">Grand Hyatt Melbourne</text>
  <text x="44" y="158" fill="#5e5a52" font-family="Arial, sans-serif" font-size="14">123 Collins Street, Melbourne VIC 3000, Australia</text>
  <text x="44" y="180" fill="#3a3630" font-family="Arial, sans-serif" font-size="14">Corner of Collins St &amp; Russell St · Free Tram Zone</text>
  <line x1="44" y1="204" x2="636" y2="204" stroke="#e4dfd4" stroke-width="1"/>
  <text x="44" y="236" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">CHECK-IN</text>
  <text x="44" y="258" fill="#151515" font-family="Arial, sans-serif" font-size="16" font-weight="bold">12 Nov 2026 · 15:00</text>
  <text x="260" y="236" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">CHECK-OUT</text>
  <text x="260" y="258" fill="#151515" font-family="Arial, sans-serif" font-size="16" font-weight="bold">14 Nov 2026 · 11:00</text>
  <text x="480" y="236" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">CONFIRMATION</text>
  <text x="480" y="258" fill="#151515" font-family="monospace" font-size="17" font-weight="bold">MEL9C4Q</text>
  <text x="44" y="308" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">ROOM TYPE</text>
  <text x="44" y="330" fill="#151515" font-family="Arial, sans-serif" font-size="15">King City View Room · Breakfast Included · 2 Nights</text>
  <text x="44" y="368" fill="#2e6b4a" font-family="Arial, sans-serif" font-size="13" font-weight="bold">Free cancellation until 9 Nov 2026 (23:59 AEDT)</text>
</svg>
`);

const SAMPLE_SKYBUS_TICKET_SVG = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 420" width="680" height="420">
  <rect width="680" height="420" fill="#faf8f3"/>
  <rect x="20" y="20" width="640" height="380" fill="#ffffff" stroke="#d8d2c5" stroke-width="2"/>
  <rect x="20" y="20" width="640" height="68" fill="#151515"/>
  <text x="44" y="54" fill="#d6c7a9" font-family="Georgia, serif" font-size="22" letter-spacing="1">SKYBUS · MELBOURNE CITY EXPRESS</text>
  <text x="44" y="74" fill="#a8a399" font-family="Arial, sans-serif" font-size="11" letter-spacing="2">SAMPLE AIRPORT TRANSFER FOR HIPLAH VAULT PREVIEW</text>
  <text x="44" y="138" fill="#151515" font-family="Georgia, serif" font-size="28" font-weight="bold">Melbourne Airport → Southern Cross</text>
  <text x="44" y="168" fill="#5e5a52" font-family="Arial, sans-serif" font-size="14">12 Nov - 14 Nov 2026 · 4 Adult Return Tickets · Runs every 10 min</text>
  <text x="44" y="220" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">TICKET CODE</text>
  <text x="44" y="246" fill="#151515" font-family="monospace" font-size="22" font-weight="bold">SKY74210</text>
  <text x="44" y="300" fill="#5e5a52" font-family="Arial, sans-serif" font-size="13">Board outside Terminal 2 curb bay. Drops directly at Southern Cross Station CBD.</text>
</svg>
`);

export const DEMO_ATTACHMENT_URLS: Record<string, string> = {
  "demo-att-flight": SAMPLE_BOARDING_PASS_SVG,
  "demo-att-hotel": SAMPLE_STAY_VOUCHER_SVG,
  "demo-att-skybus": SAMPLE_SKYBUS_TICKET_SVG,
};

/* ==========================================================================
   1. Sample hiplah Plan (Three Days in Melbourne)
   ========================================================================== */

export const DEMO_PLAN_DETAIL: PlanDetail = {
  plan: {
    id: "demo-plan-melbourne",
    owner_id: "demo-owner",
    chapter_id: null,
    title: "Three Days in Melbourne",
    country: "Australia",
    start_date: "2026-11-12",
    end_date: "2026-11-14",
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
      plan_id: "demo-plan-melbourne",
      day_number: 1,
      plan_date: "2026-11-12",
      title: "Arrival, Collins Street & Carlton Gardens",
      summary:
        "Land at MEL, ride SkyBus into the CBD, drop bags at Grand Hyatt Melbourne, grab first flat whites, and loop past Melbourne Central and Carlton Gardens.",
      night_area: "Melbourne CBD",
      stay_name: "Grand Hyatt Melbourne",
      stay_map_url: "https://maps.google.com/?q=Grand+Hyatt+Melbourne",
      stay_latitude: -37.81475,
      stay_longitude: 144.97028,
      transports: ["Flight SQ237 (SIN -> MEL)", "SkyBus & Route 35 Tram"],
      linked_subchapter_id: null,
      sort_order: 0,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
      linked_subchapter: null,
    },
    {
      id: "demo-day-2",
      plan_id: "demo-plan-melbourne",
      day_number: 2,
      plan_date: "2026-11-13",
      title: "River, Bourke Street & Block Arcade",
      summary:
        "Morning market brunch, Bourke Street clock tower and Block Arcade meringue tarts, then dusk skyline reflections along Southbank on the Yarra.",
      night_area: "Melbourne CBD",
      stay_name: "Grand Hyatt Melbourne",
      stay_map_url: "https://maps.google.com/?q=Grand+Hyatt+Melbourne",
      stay_latitude: -37.81475,
      stay_longitude: 144.97028,
      transports: ["Free Tram Zone", "Yarra River Walk"],
      linked_subchapter_id: null,
      sort_order: 1,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
      linked_subchapter: null,
    },
    {
      id: "demo-day-3",
      plan_id: "demo-plan-melbourne",
      day_number: 3,
      plan_date: "2026-11-14",
      title: "Flinders Street, Riverland & Shrine of Remembrance",
      summary:
        "Flinders Street Station and St Paul's Cathedral, Princes Bridge and Riverland waterfront, then a final pause on the Shrine lawn before SkyBus to MEL.",
      night_area: null,
      stay_name: null,
      stay_map_url: null,
      stay_latitude: null,
      stay_longitude: null,
      transports: ["SkyBus Southern Cross -> MEL Terminal 2 (25 min)"],
      linked_subchapter_id: null,
      sort_order: 2,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
      linked_subchapter: null,
    },
  ],
  stops: [
    {
      id: "demo-stop-1",
      day_id: "demo-day-1",
      plan_id: "demo-plan-melbourne",
      sort_order: 0,
      start_time: "10:55",
      title: "Arrive at Melbourne Airport (MEL) & SkyBus",
      address: "Departure Dr, Melbourne Airport VIC 3045",
      map_url: "https://maps.google.com/?q=Melbourne+Airport+Terminal+2",
      latitude: -37.66901,
      longitude: 144.84103,
      drive_duration: "25 min SkyBus to Southern Cross",
      notes: "Scan SkyBus return code SKY74210 from hiplah Vault and pick up Myki cards at Southern Cross.",
      backup_option: "Direct rideshare to Collins Street if traveling with extra bags.",
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-2",
      day_id: "demo-day-1",
      plan_id: "demo-plan-melbourne",
      sort_order: 1,
      start_time: "13:15",
      title: "Bag Drop, Collins Street Coffee & Melbourne Central",
      address: "123 Collins St & La Trobe St, Melbourne VIC 3000",
      map_url: "https://maps.google.com/?q=Melbourne+Central+Station",
      latitude: -37.81024,
      longitude: 144.96276,
      drive_duration: "10 min tram",
      notes: "Drop bags at Grand Hyatt Melbourne, grab flat whites off Collins St, and hop Route 35 past Stop 6.",
      backup_option: "State Library Victoria reading room if an afternoon shower passes through.",
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-3",
      day_id: "demo-day-1",
      plan_id: "demo-plan-melbourne",
      sort_order: 2,
      start_time: "15:45",
      title: "Royal Exhibition Building & Carlton Gardens",
      address: "9 Nicholson St, Carlton VIC 3053",
      map_url: "https://maps.google.com/?q=Royal+Exhibition+Building+Melbourne",
      latitude: -37.80473,
      longitude: 144.97167,
      drive_duration: "8 min walk",
      notes: "Walk under the elm avenues for clear late-afternoon frames of the historic dome.",
      backup_option: "Melbourne Museum right across the plaza.",
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-4",
      day_id: "demo-day-2",
      plan_id: "demo-plan-melbourne",
      sort_order: 0,
      start_time: "08:45",
      title: "Queen Victoria Market & State Library Victoria",
      address: "Queen St & 328 Swanston St, Melbourne VIC 3000",
      map_url: "https://maps.google.com/?q=Queen+Victoria+Market+Melbourne",
      latitude: -37.80761,
      longitude: 144.95679,
      drive_duration: "12 min tram",
      notes: "Warm borek and jam doughnuts at the market sheds, then look down into the La Trobe Reading Room.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-5",
      day_id: "demo-day-2",
      plan_id: "demo-plan-melbourne",
      sort_order: 1,
      start_time: "13:30",
      title: "Bourke Street Clock Tower & Block Arcade Pastries",
      address: "350 Bourke St & 282 Collins St, Melbourne VIC 3000",
      map_url: "https://maps.google.com/?q=The+Block+Arcade+Melbourne",
      latitude: -37.81584,
      longitude: 144.96452,
      drive_duration: "10 min walk",
      notes: "Stop by the tiered patisserie window for passionfruit meringue tarts and almond cake.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-6",
      day_id: "demo-day-2",
      plan_id: "demo-plan-melbourne",
      sort_order: 2,
      start_time: "17:45",
      title: "Southbank Promenade & Yarra Skyline Dusk",
      address: "Southbank Promenade, Melbourne VIC 3006",
      map_url: "https://maps.google.com/?q=Southbank+Promenade+Melbourne",
      latitude: -37.82055,
      longitude: 144.96523,
      drive_duration: "8 min walk across footbridge",
      notes: "Still skyline and observation wheel reflections along the river before dinner.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-7",
      day_id: "demo-day-3",
      plan_id: "demo-plan-melbourne",
      sort_order: 0,
      start_time: "10:30",
      title: "Flinders Street, St Paul's, Princes Bridge & Riverland",
      address: "Flinders St & Swanston St, Melbourne VIC 3000",
      map_url: "https://maps.google.com/?q=Flinders+Street+Station+Melbourne",
      latitude: -37.81827,
      longitude: 144.96706,
      drive_duration: "6 min walk",
      notes: "Shoot the copper domes and cathedral spires, cross Princes Bridge toward the Arts Centre spire, and grab drinks by the moored boats.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-8",
      day_id: "demo-day-3",
      plan_id: "demo-plan-melbourne",
      sort_order: 1,
      start_time: "14:00",
      title: "Royal Botanic Gardens & Shrine of Remembrance",
      address: "Birdwood Ave, Melbourne VIC 3004",
      map_url: "https://maps.google.com/?q=Shrine+of+Remembrance+Melbourne",
      latitude: -37.83051,
      longitude: 144.97344,
      drive_duration: "12 min tram",
      notes: "Final quiet pause on the Shrine lawn beside the gardens before heading back to collect bags.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-9",
      day_id: "demo-day-3",
      plan_id: "demo-plan-melbourne",
      sort_order: 2,
      start_time: "16:30",
      title: "Return SkyBus to Melbourne Airport (MEL)",
      address: "Southern Cross Station -> Melbourne Airport T2",
      map_url: "https://maps.google.com/?q=Southern+Cross+Station+Melbourne",
      latitude: -37.81835,
      longitude: 144.95252,
      drive_duration: "25 min SkyBus",
      notes: "Scan return code SKY74210 at Southern Cross for the evening flight home.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
  ],
  unlinkedChapters: [],
};

/* ==========================================================================
   2. Sample hiplah Finance (AUD -> SGD Expense Tracker + Static FX Rates)
   ========================================================================== */

export const DEMO_FX_RATES: FxRatesResponse = {
  base: "USD",
  updatedAt: "2026-11-12T00:00:00.000Z",
  attribution: "Sample FX Rates",
  rates: {
    USD: 1,
    SGD: 1.33,
    AUD: 1.5287,
    NZD: 1.66,
    MYR: 4.38,
    EUR: 0.92,
    GBP: 0.78,
    KRW: 1385,
    THB: 34.6,
    TWD: 32.1,
    HKD: 7.78,
    CNY: 7.22,
  },
};

const DEMO_MEMBERS: ExpenseTrackerMember[] = [
  {
    id: "demo-m-maya",
    tracker_id: "demo-fin-melbourne",
    name: "Maya",
    sort_order: 0,
    created_at: "2026-10-01T08:00:00.000Z",
  },
  {
    id: "demo-m-alex",
    tracker_id: "demo-fin-melbourne",
    name: "Alex",
    sort_order: 1,
    created_at: "2026-10-01T08:00:00.000Z",
  },
  {
    id: "demo-m-sam",
    tracker_id: "demo-fin-melbourne",
    name: "Sam",
    sort_order: 2,
    created_at: "2026-10-01T08:00:00.000Z",
  },
  {
    id: "demo-m-ben",
    tracker_id: "demo-fin-melbourne",
    name: "Ben",
    sort_order: 3,
    created_at: "2026-10-01T08:00:00.000Z",
  },
];

const DEMO_ENTRIES: ExpenseEntry[] = [
  {
    id: "demo-exp-1",
    tracker_id: "demo-fin-melbourne",
    client_tx_id: "demo-tx-1",
    entry_type: "expense",
    plan_day_id: "demo-day-1",
    title: "Grand Hyatt Melbourne (2 nights)",
    category: "Stay",
    amount_minor: 56000,
    currency: "AUD",
    fx_rate: 0.87,
    base_amount_minor: 48720,
    paid_by_member_id: "demo-m-maya",
    split_type: "equal",
    expense_date: "2026-11-12",
    notes: "Pushed from hiplah Vault · Shared hotel booking",
    added_by: "Maya",
    created_at: "2026-11-12T06:00:00.000Z",
    updated_at: "2026-11-12T06:00:00.000Z",
    splits: [
      { id: "s1", entry_id: "demo-exp-1", member_id: "demo-m-maya", share_value: 1, amount_minor: 14000, base_amount_minor: 12180 },
      { id: "s2", entry_id: "demo-exp-1", member_id: "demo-m-alex", share_value: 1, amount_minor: 14000, base_amount_minor: 12180 },
      { id: "s3", entry_id: "demo-exp-1", member_id: "demo-m-sam", share_value: 1, amount_minor: 14000, base_amount_minor: 12180 },
      { id: "s4", entry_id: "demo-exp-1", member_id: "demo-m-ben", share_value: 1, amount_minor: 14000, base_amount_minor: 12180 },
    ],
  },
  {
    id: "demo-exp-2",
    tracker_id: "demo-fin-melbourne",
    client_tx_id: "demo-tx-2",
    entry_type: "expense",
    plan_day_id: "demo-day-1",
    title: "SkyBus City Express (4 return)",
    category: "Transport",
    amount_minor: 16000,
    currency: "AUD",
    fx_rate: 0.87,
    base_amount_minor: 13920,
    paid_by_member_id: "demo-m-alex",
    split_type: "equal",
    expense_date: "2026-11-12",
    notes: "Melbourne Airport <-> Southern Cross",
    added_by: "Alex",
    created_at: "2026-11-12T11:20:00.000Z",
    updated_at: "2026-11-12T11:20:00.000Z",
    splits: [
      { id: "s5", entry_id: "demo-exp-2", member_id: "demo-m-maya", share_value: 1, amount_minor: 4000, base_amount_minor: 3480 },
      { id: "s6", entry_id: "demo-exp-2", member_id: "demo-m-alex", share_value: 1, amount_minor: 4000, base_amount_minor: 3480 },
      { id: "s7", entry_id: "demo-exp-2", member_id: "demo-m-sam", share_value: 1, amount_minor: 4000, base_amount_minor: 3480 },
      { id: "s8", entry_id: "demo-exp-2", member_id: "demo-m-ben", share_value: 1, amount_minor: 4000, base_amount_minor: 3480 },
    ],
  },
  {
    id: "demo-exp-3",
    tracker_id: "demo-fin-melbourne",
    client_tx_id: "demo-tx-3",
    entry_type: "expense",
    plan_day_id: "demo-day-1",
    title: "Collins Street Flat Whites & Pastries",
    category: "Food",
    amount_minor: 4800,
    currency: "AUD",
    fx_rate: 0.87,
    base_amount_minor: 4176,
    paid_by_member_id: "demo-m-sam",
    split_type: "equal",
    expense_date: "2026-11-12",
    notes: "First morning round near the hotel",
    added_by: "Sam",
    created_at: "2026-11-12T13:30:00.000Z",
    updated_at: "2026-11-12T13:30:00.000Z",
    splits: [
      { id: "s9", entry_id: "demo-exp-3", member_id: "demo-m-maya", share_value: 1, amount_minor: 1200, base_amount_minor: 1044 },
      { id: "s10", entry_id: "demo-exp-3", member_id: "demo-m-alex", share_value: 1, amount_minor: 1200, base_amount_minor: 1044 },
      { id: "s11", entry_id: "demo-exp-3", member_id: "demo-m-sam", share_value: 1, amount_minor: 1200, base_amount_minor: 1044 },
      { id: "s12", entry_id: "demo-exp-3", member_id: "demo-m-ben", share_value: 1, amount_minor: 1200, base_amount_minor: 1044 },
    ],
  },
  {
    id: "demo-exp-4",
    tracker_id: "demo-fin-melbourne",
    client_tx_id: "demo-tx-4",
    entry_type: "expense",
    plan_day_id: "demo-day-2",
    title: "Queen Victoria Market Brunch & Doughnuts",
    category: "Food",
    amount_minor: 9600,
    currency: "AUD",
    fx_rate: 0.87,
    base_amount_minor: 8352,
    paid_by_member_id: "demo-m-ben",
    split_type: "equal",
    expense_date: "2026-11-13",
    notes: "Borek, hot jam doughnuts & fruit boxes",
    added_by: "Ben",
    created_at: "2026-11-13T10:15:00.000Z",
    updated_at: "2026-11-13T10:15:00.000Z",
    splits: [
      { id: "s13", entry_id: "demo-exp-4", member_id: "demo-m-maya", share_value: 1, amount_minor: 2400, base_amount_minor: 2088 },
      { id: "s14", entry_id: "demo-exp-4", member_id: "demo-m-alex", share_value: 1, amount_minor: 2400, base_amount_minor: 2088 },
      { id: "s15", entry_id: "demo-exp-4", member_id: "demo-m-sam", share_value: 1, amount_minor: 2400, base_amount_minor: 2088 },
      { id: "s16", entry_id: "demo-exp-4", member_id: "demo-m-ben", share_value: 1, amount_minor: 2400, base_amount_minor: 2088 },
    ],
  },
  {
    id: "demo-exp-5",
    tracker_id: "demo-fin-melbourne",
    client_tx_id: "demo-tx-5",
    entry_type: "expense",
    plan_day_id: "demo-day-2",
    title: "Southbank Dinner along the Yarra",
    category: "Food",
    amount_minor: 19200,
    currency: "AUD",
    fx_rate: 0.87,
    base_amount_minor: 16704,
    paid_by_member_id: "demo-m-alex",
    split_type: "equal",
    expense_date: "2026-11-13",
    notes: "Shared plates after sunset walk",
    added_by: "Alex",
    created_at: "2026-11-13T19:45:00.000Z",
    updated_at: "2026-11-13T19:45:00.000Z",
    splits: [
      { id: "s17", entry_id: "demo-exp-5", member_id: "demo-m-maya", share_value: 1, amount_minor: 4800, base_amount_minor: 4176 },
      { id: "s18", entry_id: "demo-exp-5", member_id: "demo-m-alex", share_value: 1, amount_minor: 4800, base_amount_minor: 4176 },
      { id: "s19", entry_id: "demo-exp-5", member_id: "demo-m-sam", share_value: 1, amount_minor: 4800, base_amount_minor: 4176 },
      { id: "s20", entry_id: "demo-exp-5", member_id: "demo-m-ben", share_value: 1, amount_minor: 4800, base_amount_minor: 4176 },
    ],
  },
  {
    id: "demo-exp-6",
    tracker_id: "demo-fin-melbourne",
    client_tx_id: "demo-tx-6",
    entry_type: "expense",
    plan_day_id: "demo-day-3",
    title: "Block Arcade Meringue Tarts & Riverland Drinks",
    category: "Food",
    amount_minor: 14400,
    currency: "AUD",
    fx_rate: 0.87,
    base_amount_minor: 12528,
    paid_by_member_id: "demo-m-sam",
    split_type: "equal",
    expense_date: "2026-11-14",
    notes: "Patisserie box + afternoon round by the Yarra boats",
    added_by: "Sam",
    created_at: "2026-11-14T15:10:00.000Z",
    updated_at: "2026-11-14T15:10:00.000Z",
    splits: [
      { id: "s21", entry_id: "demo-exp-6", member_id: "demo-m-maya", share_value: 1, amount_minor: 3600, base_amount_minor: 3132 },
      { id: "s22", entry_id: "demo-exp-6", member_id: "demo-m-alex", share_value: 1, amount_minor: 3600, base_amount_minor: 3132 },
      { id: "s23", entry_id: "demo-exp-6", member_id: "demo-m-sam", share_value: 1, amount_minor: 3600, base_amount_minor: 3132 },
      { id: "s24", entry_id: "demo-exp-6", member_id: "demo-m-ben", share_value: 1, amount_minor: 3600, base_amount_minor: 3132 },
    ],
  },
];

const demoCalc = computeBalancesAndSettlements(
  DEMO_MEMBERS.map((m) => m.id),
  DEMO_ENTRIES,
);

export const DEMO_FINANCE_DETAIL: ExpenseTrackerDetail = {
  tracker: {
    id: "demo-fin-melbourne",
    owner_id: "demo-owner",
    title: "Three Days in Melbourne",
    base_currency: "SGD",
    fx_rates: { AUD: 0.87 },
    plan_id: "demo-plan-melbourne",
    chapter_id: null,
    share_token: "demo-fin-token",
    companion_enabled: false,
    created_at: "2026-10-01T08:00:00.000Z",
    updated_at: "2026-11-14T15:10:00.000Z",
  },
  members: DEMO_MEMBERS,
  entries: DEMO_ENTRIES,
  linked_plan: {
    id: "demo-plan-melbourne",
    title: "Three Days in Melbourne",
    country: "Australia",
    start_date: "2026-11-12",
    end_date: "2026-11-14",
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
   3. Sample hiplah Vault (At-the-Counter Bookings + Driver Card + Tickets)
   ========================================================================== */

export const DEMO_VAULT_DETAIL: VaultDetail = {
  id: "demo-vault-melbourne",
  owner_id: "demo-owner",
  title: "Three Days in Melbourne",
  country: "Australia",
  start_date: "2026-11-12",
  end_date: "2026-11-14",
  plan_id: "demo-plan-melbourne",
  finance_tracker_id: "demo-fin-melbourne",
  chapter_id: null,
  share_token: "demo-vault-token",
  companion_enabled: true,
  pin_version: 1,
  created_at: "2026-10-01T08:00:00.000Z",
  updated_at: "2026-10-20T08:00:00.000Z",
  linked_plan: {
    id: "demo-plan-melbourne",
    title: "Three Days in Melbourne",
    country: "Australia",
    start_date: "2026-11-12",
    end_date: "2026-11-14",
  },
  linked_finance: {
    id: "demo-fin-melbourne",
    title: "Three Days in Melbourne",
    base_currency: "SGD",
  },
  linked_chapter: null,
  bookings: [
    {
      id: "demo-bk-flight",
      vault_id: "demo-vault-melbourne",
      category: "flight",
      title: "Flight SQ237 · SIN -> MEL",
      provider: "Singapore Airlines",
      confirmation_code: "HP8M2K",
      status: "confirmed",
      visibility: "personal",
      start_at: "2026-11-12T00:25:00+08:00",
      end_at: "2026-11-12T10:55:00+11:00",
      timezone: "Asia/Singapore",
      end_timezone: "Australia/Melbourne",
      all_day: false,
      location_name: "Changi Airport T3 -> Melbourne Airport T2",
      address: "65 Airport Blvd, Terminal 3, Singapore 819663",
      local_address: null,
      map_url: "https://maps.google.com/?q=Changi+Airport+Terminal+3",
      free_cancel_until: null,
      amount_minor: 74200,
      currency: "SGD",
      notes: "Online check-in opens 48h prior. Seat 42K window selected for demo passenger.",
      details_json: {
        flight_number: "SQ237",
        terminal: "Departure T3 · Arrival T2",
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
          vault_id: "demo-vault-melbourne",
          original_filename: "SQ237-Boarding-Pass-Sample.png",
          mime_type: "image/png",
          file_size_bytes: 4200,
          file_hash: null,
          is_primary: true,
          created_at: "2026-10-01T08:00:00.000Z",
        },
      ],
    },
    {
      id: "demo-bk-skybus",
      vault_id: "demo-vault-melbourne",
      category: "train_ferry",
      title: "SkyBus City Express · MEL <-> Southern Cross",
      provider: "SkyBus Melbourne",
      confirmation_code: "SKY74210",
      status: "confirmed",
      visibility: "shared",
      start_at: "2026-11-12T11:30:00+11:00",
      end_at: "2026-11-12T11:55:00+11:00",
      timezone: "Australia/Melbourne",
      end_timezone: "Australia/Melbourne",
      all_day: false,
      location_name: "Melbourne Airport T2 Curbside",
      address: "Departure Dr, Melbourne Airport VIC 3045",
      local_address:
        "SkyBus Melbourne City Express\nTerminal 2 Curb Bay -> Southern Cross Station CBD",
      map_url: "https://maps.google.com/?q=Southern+Cross+Station+Melbourne",
      free_cancel_until: null,
      amount_minor: 16000,
      currency: "AUD",
      notes: "4 Adult Return tickets. Scan barcode at T2 curb bay; buses run every 10 minutes.",
      details_json: {
        passengers: "4 Adults (Return)",
        duration: "25 min direct to CBD",
      },
      pushed_plan_stop_id: "demo-stop-1",
      pushed_finance_entry_id: "demo-exp-2",
      source_type: "manual",
      source_ref: null,
      sort_order: 1,
      created_at: "2026-10-01T08:05:00.000Z",
      updated_at: "2026-10-01T08:05:00.000Z",
      attachments: [
        {
          id: "demo-att-skybus",
          booking_id: "demo-bk-skybus",
          vault_id: "demo-vault-melbourne",
          original_filename: "SkyBus-City-Express-Sample.png",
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
      vault_id: "demo-vault-melbourne",
      category: "hotel",
      title: "Grand Hyatt Melbourne (2 Nights)",
      provider: "World of Hyatt",
      confirmation_code: "MEL9C4Q",
      status: "confirmed",
      visibility: "shared",
      start_at: "2026-11-12T15:00:00+11:00",
      end_at: "2026-11-14T11:00:00+11:00",
      timezone: "Australia/Melbourne",
      end_timezone: "Australia/Melbourne",
      all_day: false,
      location_name: "Grand Hyatt Melbourne",
      address: "123 Collins St, Melbourne VIC 3000, Australia",
      local_address:
        "Grand Hyatt Melbourne\n123 Collins Street, Melbourne VIC 3000\nCorner of Collins St & Russell St · Free Tram Zone",
      map_url: "https://maps.google.com/?q=Grand+Hyatt+Melbourne",
      free_cancel_until: "2026-11-09T23:59:00+11:00",
      amount_minor: 56000,
      currency: "AUD",
      notes: "King City View rooms with breakfast included. Concierge bag drop available from 11:30.",
      details_json: {
        room_type: "King City View · Non-smoking",
        breakfast_included: "Included daily (06:30 - 10:30)",
        check_in_window: "15:00 check-in · 11:00 check-out",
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
          vault_id: "demo-vault-melbourne",
          original_filename: "Grand-Hyatt-Melbourne-Voucher-Sample.png",
          mime_type: "image/png",
          file_size_bytes: 3600,
          file_hash: null,
          is_primary: true,
          created_at: "2026-10-01T08:10:00.000Z",
        },
      ],
    },
    {
      id: "demo-bk-walk",
      vault_id: "demo-vault-melbourne",
      category: "ticket",
      title: "Melbourne Laneways & Arcades Walk",
      provider: "Forwarded Email (bookings@example.com)",
      confirmation_code: "MEL519A",
      status: "confirmed",
      visibility: "shared",
      start_at: "2026-11-13T13:30:00+11:00",
      end_at: "2026-11-13T15:30:00+11:00",
      timezone: "Australia/Melbourne",
      end_timezone: "Australia/Melbourne",
      all_day: false,
      location_name: "The Block Arcade, Collins St",
      address: "282 Collins St, Melbourne VIC 3000, Australia",
      local_address:
        "The Block Arcade\n282 Collins Street, Melbourne VIC 3000\nMeet outside Elizabeth St entrance",
      map_url: "https://maps.google.com/?q=The+Block+Arcade+Melbourne",
      free_cancel_until: null,
      amount_minor: 12000,
      currency: "AUD",
      notes: "Sample booking forwarded to vault-demo@vault.hiplah.com from bookings@example.com.",
      details_json: {
        guests_count: "4 Adults",
        meeting_point: "Elizabeth St entrance · 13:20 AEDT",
      },
      pushed_plan_stop_id: "demo-stop-5",
      pushed_finance_entry_id: null,
      source_type: "email_inbound",
      source_ref: "vault-demo@vault.hiplah.com",
      email_text_body:
        "Your booking is confirmed.\nMelbourne Laneways & Arcades Walk\nSat 13 Nov, 1:30 PM\nMeet outside the Elizabeth St entrance of The Block Arcade.\nBooking reference: MEL519A",
      email_html_snapshot:
        '<table style="width:100%;border-collapse:collapse;font-family:Arial,sans-serif"><tr><td style="padding:16px;background:#f4efe6;color:#222"><h2 style="margin:0 0 8px">Booking confirmed</h2><p style="margin:0">Melbourne Laneways &amp; Arcades Walk</p></td></tr><tr><td style="padding:16px;color:#222">Sat 13 Nov, 1:30 PM. Meet outside the Elizabeth St entrance of The Block Arcade.<br>Booking reference: <strong>MEL519A</strong></td></tr></table>',
      has_email_body: true,
      has_email_html: true,
      sort_order: 3,
      created_at: "2026-10-01T08:15:00.000Z",
      updated_at: "2026-10-01T08:15:00.000Z",
      attachments: [],
    },
    {
      id: "demo-bk-insurance",
      vault_id: "demo-vault-melbourne",
      category: "insurance",
      title: "Travel Protection Policy (Maya)",
      provider: "Southern Cross Sample Cover",
      confirmation_code: "POL-DEMO-8821",
      status: "confirmed",
      visibility: "personal",
      start_at: "2026-11-12T00:00:00+08:00",
      end_at: "2026-11-14T23:59:00+11:00",
      timezone: "Asia/Singapore",
      end_timezone: "Australia/Melbourne",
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
