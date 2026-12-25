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
   Sample Boarding Pass, Stay & Car Rental Inline SVG Tickets (Zero R2 / Auth)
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
  <text x="44" y="132" fill="#151515" font-family="Georgia, serif" font-size="28" font-weight="bold">Collingwood Loft Apartments</text>
  <text x="44" y="158" fill="#5e5a52" font-family="Arial, sans-serif" font-size="14">88 Smith Street, Collingwood VIC 3066, Australia</text>
  <text x="44" y="180" fill="#3a3630" font-family="Arial, sans-serif" font-size="14">Corner of Smith St &amp; Stanley St · Tram 86 Stop 15</text>
  <line x1="44" y1="204" x2="636" y2="204" stroke="#e4dfd4" stroke-width="1"/>
  <text x="44" y="236" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">CHECK-IN</text>
  <text x="44" y="258" fill="#151515" font-family="Arial, sans-serif" font-size="16" font-weight="bold">12 Nov 2026 · 15:00</text>
  <text x="260" y="236" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">CHECK-OUT</text>
  <text x="260" y="258" fill="#151515" font-family="Arial, sans-serif" font-size="16" font-weight="bold">15 Nov 2026 · 11:00</text>
  <text x="480" y="236" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">CONFIRMATION</text>
  <text x="480" y="258" fill="#151515" font-family="monospace" font-size="17" font-weight="bold">MEL9C4Q</text>
  <text x="44" y="308" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">APARTMENT</text>
  <text x="44" y="330" fill="#151515" font-family="Arial, sans-serif" font-size="15">2-Bedroom Loft · Self Check-In Keypad · 3 Nights</text>
  <text x="44" y="368" fill="#2e6b4a" font-family="Arial, sans-serif" font-size="13" font-weight="bold">Free cancellation until 28 Dec 2026 (23:59 AEDT)</text>
</svg>
`);

const SAMPLE_CAR_RENTAL_SVG = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 420" width="680" height="420">
  <rect width="680" height="420" fill="#faf8f3"/>
  <rect x="20" y="20" width="640" height="380" fill="#ffffff" stroke="#d8d2c5" stroke-width="2"/>
  <rect x="20" y="20" width="640" height="68" fill="#151515"/>
  <text x="44" y="54" fill="#d6c7a9" font-family="Georgia, serif" font-size="22" letter-spacing="1">COASTLINE RENTALS · SUV VOUCHER</text>
  <text x="44" y="74" fill="#a8a399" font-family="Arial, sans-serif" font-size="11" letter-spacing="2">SAMPLE CAR RENTAL FOR HIPLAH VAULT PREVIEW</text>
  <text x="44" y="138" fill="#151515" font-family="Georgia, serif" font-size="30" font-weight="bold">Melbourne Airport SUV</text>
  <text x="44" y="168" fill="#5e5a52" font-family="Arial, sans-serif" font-size="14">15 Nov 2026 · 08:30 AEDT · Midsize AWD SUV (Automatic)</text>
  <text x="44" y="220" fill="#8b8374" font-family="Arial, sans-serif" font-size="11" letter-spacing="1.5">PICKUP CODE</text>
  <text x="44" y="246" fill="#151515" font-family="monospace" font-size="22" font-weight="bold">AVS74210</text>
  <text x="44" y="300" fill="#5e5a52" font-family="Arial, sans-serif" font-size="13">Collect keys at Melbourne Airport T2 Ground Floor desk. Full-to-full fuel policy.</text>
</svg>
`);

export const DEMO_ATTACHMENT_URLS: Record<string, string> = {
  "demo-att-flight": SAMPLE_BOARDING_PASS_SVG,
  "demo-att-hotel": SAMPLE_STAY_VOUCHER_SVG,
  "demo-att-car": SAMPLE_CAR_RENTAL_SVG,
};

/* ==========================================================================
   1. Sample hiplah Plan (Melbourne & the Great Ocean Road)
   ========================================================================== */

export const DEMO_PLAN_DETAIL: PlanDetail = {
  plan: {
    id: "demo-plan-melbourne",
    owner_id: "demo-owner",
    chapter_id: null,
    title: "Melbourne & the Great Ocean Road",
    country: "Australia",
    start_date: "2026-11-12",
    end_date: "2026-11-16",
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
      title: "Arrival, Fitzroy Coffee & Southbank Dusk",
      summary:
        "Land at MEL, drop bags in Collingwood, grab first flat whites in Fitzroy, wander Carlton Gardens, and catch sunset along the Yarra.",
      night_area: "Collingwood, Melbourne",
      stay_name: "Collingwood Loft Apartments",
      stay_map_url: "https://maps.google.com/?q=Smith+Street+Collingwood+VIC",
      transports: ["Flight SQ237 (SIN -> MEL)", "SkyBus & Tram 86"],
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
      title: "Queen Victoria Market & Royal Botanic Gardens",
      summary:
        "Morning produce boxes and warm pastries at Queen Victoria Market, State Library Victoria under the dome, and a slow afternoon in the gardens.",
      night_area: "Collingwood, Melbourne",
      stay_name: "Collingwood Loft Apartments",
      stay_map_url: "https://maps.google.com/?q=Smith+Street+Collingwood+VIC",
      transports: ["Route 35 City Circle Tram", "Walking loop"],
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
      title: "Flinders Street, Arcade Pastries & St Kilda Coast",
      summary:
        "Morning architecture walk from Flinders Street and St Paul's through Block Arcade to Princes Bridge, then Tram 96 to St Kilda and Brighton.",
      night_area: "Collingwood, Melbourne",
      stay_name: "Collingwood Loft Apartments",
      stay_map_url: "https://maps.google.com/?q=Smith+Street+Collingwood+VIC",
      transports: ["Tram 96 to St Kilda", "Sandringham Line to Brighton"],
      linked_subchapter_id: null,
      sort_order: 2,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
      linked_subchapter: null,
    },
    {
      id: "demo-day-4",
      plan_id: "demo-plan-melbourne",
      day_number: 4,
      plan_date: "2026-11-15",
      title: "Geelong, Torquay & Great Ocean Road",
      summary:
        "Pick up the SUV, stop for coffee in Geelong and Torquay, and chase late coastal light at the Twelve Apostles, Bay of Martyrs, and Bay of Islands.",
      night_area: "Torquay, Victoria",
      stay_name: "Torquay Coastal Stay",
      stay_map_url: "https://maps.google.com/?q=Torquay+Esplanade+VIC",
      transports: ["Midsize AWD SUV (Great Ocean Road)"],
      linked_subchapter_id: null,
      sort_order: 3,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
      linked_subchapter: null,
    },
    {
      id: "demo-day-5",
      plan_id: "demo-plan-melbourne",
      day_number: 5,
      plan_date: "2026-11-16",
      title: "Coastal Coffee & Flight Home",
      summary:
        "Easy morning flat whites along Torquay Esplanade before driving north to return the SUV at Melbourne Airport.",
      night_area: null,
      stay_name: null,
      stay_map_url: null,
      transports: ["SUV return to MEL Terminal 2 (90 min drive)"],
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
      plan_id: "demo-plan-melbourne",
      sort_order: 0,
      start_time: "10:55",
      title: "Arrive at Melbourne Airport (MEL)",
      address: "Departure Dr, Melbourne Airport VIC 3045",
      map_url: "https://maps.google.com/?q=Melbourne+Airport+Terminal+2",
      drive_duration: "35 min to Collingwood",
      notes: "Clear arrivals, grab Myki cards, and head straight to Smith Street.",
      backup_option: "SkyBus to Southern Cross Station if highway traffic is heavy.",
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-2",
      day_id: "demo-day-1",
      plan_id: "demo-plan-melbourne",
      sort_order: 1,
      start_time: "13:00",
      title: "First Flat White in Fitzroy & Carlton Gardens",
      address: "Gertrude St, Fitzroy & 9 Nicholson St, Carlton VIC",
      map_url: "https://maps.google.com/?q=Royal+Exhibition+Building+Melbourne",
      drive_duration: "10 min walk from apartment",
      notes: "Drop bags at Collingwood Loft, warm up with coffee, and walk beneath the Royal Exhibition Building dome.",
      backup_option: "State Library Victoria reading room if a Melbourne shower rolls in.",
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-3",
      day_id: "demo-day-1",
      plan_id: "demo-plan-melbourne",
      sort_order: 2,
      start_time: "17:45",
      title: "Southbank & Yarra River Dusk Walk",
      address: "Southbank Promenade, Melbourne VIC 3006",
      map_url: "https://maps.google.com/?q=Southbank+Promenade+Melbourne",
      drive_duration: "15 min tram",
      notes: "Still skyline reflections along the river before an easy Collingwood dinner.",
      backup_option: "Indoor drinks along Flinders Lane.",
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-4",
      day_id: "demo-day-2",
      plan_id: "demo-plan-melbourne",
      sort_order: 0,
      start_time: "08:30",
      title: "Queen Victoria Market & State Library Victoria",
      address: "Queen St & 328 Swanston St, Melbourne VIC 3000",
      map_url: "https://maps.google.com/?q=Queen+Victoria+Market+Melbourne",
      drive_duration: "12 min tram",
      notes: "Grab market produce boxes, hot jam doughnuts, and look down into the La Trobe Reading Room.",
      backup_option: "ACMI exhibition at Federation Square.",
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-5",
      day_id: "demo-day-2",
      plan_id: "demo-plan-melbourne",
      sort_order: 1,
      start_time: "14:00",
      title: "Royal Botanic Gardens & Shrine of Remembrance",
      address: "Birdwood Ave, Melbourne VIC 3004",
      map_url: "https://maps.google.com/?q=Shrine+of+Remembrance+Melbourne",
      drive_duration: "15 min tram south",
      notes: "Slow loop around Ornamental Lake and up the Shrine steps for wide city views.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-6",
      day_id: "demo-day-3",
      plan_id: "demo-plan-melbourne",
      sort_order: 0,
      start_time: "10:00",
      title: "Flinders Street, St Paul's & Block Arcade Pastries",
      address: "282 Collins St & Flinders St, Melbourne VIC 3000",
      map_url: "https://maps.google.com/?q=Flinders+Street+Station+Melbourne",
      drive_duration: "10 min tram",
      notes: "Shoot the copper domes, cross Princes Bridge by Riverland, and pick up passionfruit meringue tarts.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-7",
      day_id: "demo-day-3",
      plan_id: "demo-plan-melbourne",
      sort_order: 1,
      start_time: "16:30",
      title: "St Kilda Pier & Brighton Bathing Boxes",
      address: "Pier Rd, St Kilda & Esplanade, Brighton VIC",
      map_url: "https://maps.google.com/?q=Brighton+Bathing+Boxes+Victoria",
      drive_duration: "25 min tram",
      notes: "Golden hour sea breeze, fish and chips near the pier, and painted beach boxes.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-8",
      day_id: "demo-day-4",
      plan_id: "demo-plan-melbourne",
      sort_order: 0,
      start_time: "08:30",
      title: "SUV Pickup, Geelong Waterfront & Torquay Coffee",
      address: "Melbourne Airport -> Geelong -> Torquay VIC",
      map_url: "https://maps.google.com/?q=Torquay+Front+Beach+VIC",
      drive_duration: "1 hr 25 min drive",
      notes: "Rental voucher AVS74210 saved in hiplah Vault. Grab road snacks and coastal flat whites.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-9",
      day_id: "demo-day-4",
      plan_id: "demo-plan-melbourne",
      sort_order: 1,
      start_time: "16:00",
      title: "Twelve Apostles, Bay of Martyrs & Bay of Islands",
      address: "Great Ocean Rd, Princetown & Peterborough VIC",
      map_url: "https://maps.google.com/?q=Twelve+Apostles+Victoria",
      drive_duration: "2 hr 15 min coastal drive",
      notes: "Pack windbreakers for the limestone cliff lookouts at golden hour before returning to Torquay.",
      backup_option: null,
      added_by: null,
      created_at: "2026-10-01T08:00:00.000Z",
      updated_at: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "demo-stop-10",
      day_id: "demo-day-5",
      plan_id: "demo-plan-melbourne",
      sort_order: 0,
      start_time: "10:30",
      title: "Torquay Esplanade Coffee & Return to MEL Airport",
      address: "14 The Esplanade, Torquay -> Melbourne Airport T2",
      map_url: "https://maps.google.com/?q=Melbourne+Airport+VIC",
      drive_duration: "1 hr 30 min drive",
      notes: "Top up fuel before dropping off the SUV for the afternoon flight back to Singapore.",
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
    title: "Collingwood Loft Apartments (3 nights)",
    category: "Stay",
    amount_minor: 78000,
    currency: "AUD",
    fx_rate: 0.87,
    base_amount_minor: 67860,
    paid_by_member_id: "demo-m-maya",
    split_type: "equal",
    expense_date: "2026-11-12",
    notes: "Pushed from hiplah Vault · Shared stay deposit",
    added_by: "Maya",
    created_at: "2026-11-12T06:00:00.000Z",
    updated_at: "2026-11-12T06:00:00.000Z",
    splits: [
      { id: "s1", entry_id: "demo-exp-1", member_id: "demo-m-maya", share_value: 1, amount_minor: 19500, base_amount_minor: 16965 },
      { id: "s2", entry_id: "demo-exp-1", member_id: "demo-m-alex", share_value: 1, amount_minor: 19500, base_amount_minor: 16965 },
      { id: "s3", entry_id: "demo-exp-1", member_id: "demo-m-sam", share_value: 1, amount_minor: 19500, base_amount_minor: 16965 },
      { id: "s4", entry_id: "demo-exp-1", member_id: "demo-m-ben", share_value: 1, amount_minor: 19500, base_amount_minor: 16965 },
    ],
  },
  {
    id: "demo-exp-2",
    tracker_id: "demo-fin-melbourne",
    client_tx_id: "demo-tx-2",
    entry_type: "expense",
    plan_day_id: "demo-day-1",
    title: "Fitzroy Flat Whites & Pastries",
    category: "Food",
    amount_minor: 4800,
    currency: "AUD",
    fx_rate: 0.87,
    base_amount_minor: 4176,
    paid_by_member_id: "demo-m-alex",
    split_type: "equal",
    expense_date: "2026-11-12",
    notes: "First morning round on Gertrude St",
    added_by: "Alex",
    created_at: "2026-11-12T13:15:00.000Z",
    updated_at: "2026-11-12T13:15:00.000Z",
    splits: [
      { id: "s5", entry_id: "demo-exp-2", member_id: "demo-m-maya", share_value: 1, amount_minor: 1200, base_amount_minor: 1044 },
      { id: "s6", entry_id: "demo-exp-2", member_id: "demo-m-alex", share_value: 1, amount_minor: 1200, base_amount_minor: 1044 },
      { id: "s7", entry_id: "demo-exp-2", member_id: "demo-m-sam", share_value: 1, amount_minor: 1200, base_amount_minor: 1044 },
      { id: "s8", entry_id: "demo-exp-2", member_id: "demo-m-ben", share_value: 1, amount_minor: 1200, base_amount_minor: 1044 },
    ],
  },
  {
    id: "demo-exp-3",
    tracker_id: "demo-fin-melbourne",
    client_tx_id: "demo-tx-3",
    entry_type: "expense",
    plan_day_id: "demo-day-2",
    title: "Queen Victoria Market Brunch & Boxes",
    category: "Food",
    amount_minor: 9600,
    currency: "AUD",
    fx_rate: 0.87,
    base_amount_minor: 8352,
    paid_by_member_id: "demo-m-sam",
    split_type: "equal",
    expense_date: "2026-11-13",
    notes: "Borek, hot jam doughnuts & fruit boxes",
    added_by: "Sam",
    created_at: "2026-11-13T10:20:00.000Z",
    updated_at: "2026-11-13T10:20:00.000Z",
    splits: [
      { id: "s9", entry_id: "demo-exp-3", member_id: "demo-m-maya", share_value: 1, amount_minor: 2400, base_amount_minor: 2088 },
      { id: "s10", entry_id: "demo-exp-3", member_id: "demo-m-alex", share_value: 1, amount_minor: 2400, base_amount_minor: 2088 },
      { id: "s11", entry_id: "demo-exp-3", member_id: "demo-m-sam", share_value: 1, amount_minor: 2400, base_amount_minor: 2088 },
      { id: "s12", entry_id: "demo-exp-3", member_id: "demo-m-ben", share_value: 1, amount_minor: 2400, base_amount_minor: 2088 },
    ],
  },
  {
    id: "demo-exp-4",
    tracker_id: "demo-fin-melbourne",
    client_tx_id: "demo-tx-4",
    entry_type: "expense",
    plan_day_id: "demo-day-3",
    title: "St Kilda Fish & Chips by the Pier",
    category: "Food",
    amount_minor: 11200,
    currency: "AUD",
    fx_rate: 0.87,
    base_amount_minor: 9744,
    paid_by_member_id: "demo-m-ben",
    split_type: "equal",
    expense_date: "2026-11-14",
    notes: "Sunset dinner after Brighton",
    added_by: "Ben",
    created_at: "2026-11-14T18:30:00.000Z",
    updated_at: "2026-11-14T18:30:00.000Z",
    splits: [
      { id: "s13", entry_id: "demo-exp-4", member_id: "demo-m-maya", share_value: 1, amount_minor: 2800, base_amount_minor: 2436 },
      { id: "s14", entry_id: "demo-exp-4", member_id: "demo-m-alex", share_value: 1, amount_minor: 2800, base_amount_minor: 2436 },
      { id: "s15", entry_id: "demo-exp-4", member_id: "demo-m-sam", share_value: 1, amount_minor: 2800, base_amount_minor: 2436 },
      { id: "s16", entry_id: "demo-exp-4", member_id: "demo-m-ben", share_value: 1, amount_minor: 2800, base_amount_minor: 2436 },
    ],
  },
  {
    id: "demo-exp-5",
    tracker_id: "demo-fin-melbourne",
    client_tx_id: "demo-tx-5",
    entry_type: "expense",
    plan_day_id: "demo-day-4",
    title: "Great Ocean Road SUV Rental & Fuel",
    category: "Transport",
    amount_minor: 32000,
    currency: "AUD",
    fx_rate: 0.87,
    base_amount_minor: 27840,
    paid_by_member_id: "demo-m-alex",
    split_type: "equal",
    expense_date: "2026-11-15",
    notes: "2-day SUV rental + coastal fuel top-up",
    added_by: "Alex",
    created_at: "2026-11-15T08:45:00.000Z",
    updated_at: "2026-11-15T08:45:00.000Z",
    splits: [
      { id: "s17", entry_id: "demo-exp-5", member_id: "demo-m-maya", share_value: 1, amount_minor: 8000, base_amount_minor: 6960 },
      { id: "s18", entry_id: "demo-exp-5", member_id: "demo-m-alex", share_value: 1, amount_minor: 8000, base_amount_minor: 6960 },
      { id: "s19", entry_id: "demo-exp-5", member_id: "demo-m-sam", share_value: 1, amount_minor: 8000, base_amount_minor: 6960 },
      { id: "s20", entry_id: "demo-exp-5", member_id: "demo-m-ben", share_value: 1, amount_minor: 8000, base_amount_minor: 6960 },
    ],
  },
  {
    id: "demo-exp-6",
    tracker_id: "demo-fin-melbourne",
    client_tx_id: "demo-tx-6",
    entry_type: "expense",
    plan_day_id: "demo-day-4",
    title: "Torquay Coastal Groceries & Dinner",
    category: "Food",
    amount_minor: 14400,
    currency: "AUD",
    fx_rate: 0.87,
    base_amount_minor: 12528,
    paid_by_member_id: "demo-m-sam",
    split_type: "equal",
    expense_date: "2026-11-15",
    notes: "Dinner & breakfast supplies after Twelve Apostles",
    added_by: "Sam",
    created_at: "2026-11-15T20:10:00.000Z",
    updated_at: "2026-11-15T20:10:00.000Z",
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
    title: "Melbourne & the Great Ocean Road",
    base_currency: "SGD",
    fx_rates: { AUD: 0.87 },
    plan_id: "demo-plan-melbourne",
    chapter_id: null,
    share_token: "demo-fin-token",
    companion_enabled: false,
    created_at: "2026-10-01T08:00:00.000Z",
    updated_at: "2026-11-15T20:10:00.000Z",
  },
  members: DEMO_MEMBERS,
  entries: DEMO_ENTRIES,
  linked_plan: {
    id: "demo-plan-melbourne",
    title: "Melbourne & the Great Ocean Road",
    country: "Australia",
    start_date: "2026-11-12",
    end_date: "2026-11-16",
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
  title: "Melbourne & the Great Ocean Road",
  country: "Australia",
  start_date: "2026-11-12",
  end_date: "2026-11-16",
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
    title: "Melbourne & the Great Ocean Road",
    country: "Australia",
    start_date: "2026-11-12",
    end_date: "2026-11-16",
  },
  linked_finance: {
    id: "demo-fin-melbourne",
    title: "Melbourne & the Great Ocean Road",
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
      id: "demo-bk-hotel",
      vault_id: "demo-vault-melbourne",
      category: "hotel",
      title: "Collingwood Loft Apartments (3 Nights)",
      provider: "Direct Stay",
      confirmation_code: "MEL9C4Q",
      status: "confirmed",
      visibility: "shared",
      start_at: "2026-11-12T15:00:00+11:00",
      end_at: "2026-11-15T11:00:00+11:00",
      timezone: "Australia/Melbourne",
      end_timezone: "Australia/Melbourne",
      all_day: false,
      location_name: "Collingwood Loft Apartments",
      address: "88 Smith St, Collingwood VIC 3066, Australia",
      local_address:
        "Collingwood Loft Apartments\n88 Smith Street, Collingwood VIC 3066\nCorner of Smith St & Stanley St · Tram 86 Stop 15",
      map_url: "https://maps.google.com/?q=Smith+Street+Collingwood+VIC",
      free_cancel_until: "2026-12-28T23:59:00+11:00",
      amount_minor: 78000,
      currency: "AUD",
      notes: "2-bedroom loft with self check-in keypad. Bag drop available from 12:30.",
      details_json: {
        room_type: "2-Bedroom Loft · Non-smoking",
        check_in_window: "15:00 check-in · 11:00 check-out",
        guests_count: "4 Adults",
      },
      pushed_plan_stop_id: "demo-stop-2",
      pushed_finance_entry_id: "demo-exp-1",
      source_type: "ai_import",
      source_ref: null,
      sort_order: 1,
      created_at: "2026-10-01T08:10:00.000Z",
      updated_at: "2026-10-01T08:10:00.000Z",
      attachments: [
        {
          id: "demo-att-hotel",
          booking_id: "demo-bk-hotel",
          vault_id: "demo-vault-melbourne",
          original_filename: "Collingwood-Loft-Voucher-Sample.png",
          mime_type: "image/png",
          file_size_bytes: 3600,
          file_hash: null,
          is_primary: true,
          created_at: "2026-10-01T08:10:00.000Z",
        },
      ],
    },
    {
      id: "demo-bk-car",
      vault_id: "demo-vault-melbourne",
      category: "car_rental",
      title: "Melbourne Airport SUV Rental (2 Days)",
      provider: "Coastline Rentals",
      confirmation_code: "AVS74210",
      status: "confirmed",
      visibility: "shared",
      start_at: "2026-11-15T08:30:00+11:00",
      end_at: "2026-11-16T12:30:00+11:00",
      timezone: "Australia/Melbourne",
      end_timezone: "Australia/Melbourne",
      all_day: false,
      location_name: "Melbourne Airport T2 Ground Floor",
      address: "Departure Dr, Melbourne Airport VIC 3045",
      local_address:
        "Melbourne Airport Rental Car Desk\nTerminal 2 Ground Floor, Melbourne Airport VIC 3045",
      map_url: "https://maps.google.com/?q=Melbourne+Airport+Terminal+2",
      free_cancel_until: null,
      amount_minor: 24000,
      currency: "AUD",
      notes: "Midsize AWD SUV for Great Ocean Road. Bring international driver's permit.",
      details_json: {
        vehicle_class: "Midsize AWD SUV (Automatic)",
        fuel_policy: "Full-to-full · Unlimited km",
      },
      pushed_plan_stop_id: "demo-stop-8",
      pushed_finance_entry_id: "demo-exp-5",
      source_type: "manual",
      source_ref: null,
      sort_order: 2,
      created_at: "2026-10-01T08:12:00.000Z",
      updated_at: "2026-10-01T08:12:00.000Z",
      attachments: [
        {
          id: "demo-att-car",
          booking_id: "demo-bk-car",
          vault_id: "demo-vault-melbourne",
          original_filename: "Melbourne-SUV-Voucher-Sample.png",
          mime_type: "image/png",
          file_size_bytes: 3100,
          file_hash: null,
          is_primary: true,
          created_at: "2026-10-01T08:12:00.000Z",
        },
      ],
    },
    {
      id: "demo-bk-coast-stay",
      vault_id: "demo-vault-melbourne",
      category: "hotel",
      title: "Torquay Coastal Stay (1 Night)",
      provider: "Forwarded Email (bookings@example.com)",
      confirmation_code: "TOR519A",
      status: "confirmed",
      visibility: "shared",
      start_at: "2026-11-15T15:00:00+11:00",
      end_at: "2026-11-16T10:00:00+11:00",
      timezone: "Australia/Melbourne",
      end_timezone: "Australia/Melbourne",
      all_day: false,
      location_name: "Torquay Esplanade",
      address: "14 The Esplanade, Torquay VIC 3228, Australia",
      local_address:
        "Torquay Coastal Stay\n14 The Esplanade, Torquay VIC 3228\nOpposite Front Beach · Off-street SUV parking",
      map_url: "https://maps.google.com/?q=Torquay+Esplanade+VIC",
      free_cancel_until: null,
      amount_minor: 32000,
      currency: "AUD",
      notes: "Sample booking forwarded to vault-demo@vault.hiplah.com from bookings@example.com.",
      details_json: {
        guests_count: "4 Adults",
        parking: "1 free coastal bay included",
      },
      pushed_plan_stop_id: "demo-stop-9",
      pushed_finance_entry_id: null,
      source_type: "email_inbound",
      source_ref: "vault-demo@vault.hiplah.com",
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
      end_at: "2026-11-16T23:59:00+11:00",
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
        coverage_summary: "Medical + Rental Excess + Baggage",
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
