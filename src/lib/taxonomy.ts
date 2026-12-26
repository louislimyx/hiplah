export const CHAPTER_CATEGORIES = [
  "Trip",
  "Day Trip",
  "Food & Cafe",
  "Event",
  "Everyday",
] as const;

export type ChapterCategory = (typeof CHAPTER_CATEGORIES)[number];

export const SUBCHAPTER_TAGS = [
  "City",
  "Nature",
  "Food & Cafe",
  "Culture",
  "Road & Transit",
  "Stay",
  "Active",
  "People",
] as const;

export type SubchapterTag = (typeof SUBCHAPTER_TAGS)[number];

export function isChapterCategory(value: string): value is ChapterCategory {
  return (CHAPTER_CATEGORIES as readonly string[]).includes(value);
}

export function isSubchapterTag(value: string): value is SubchapterTag {
  return (SUBCHAPTER_TAGS as readonly string[]).includes(value);
}

export type Region =
  | "Southeast Asia"
  | "East Asia"
  | "South & Central Asia"
  | "Oceania"
  | "Europe"
  | "North America"
  | "Latin America & Caribbean"
  | "Middle East & Africa";

type Country = { name: string; region: Region };

const regionalCountries: Record<Region, string[]> = {
  "Southeast Asia": [
    "Brunei", "Cambodia", "Indonesia", "Laos", "Malaysia", "Myanmar",
    "Philippines", "Singapore", "Thailand", "Timor-Leste", "Vietnam",
  ],
  "East Asia": [
    "China", "Hong Kong", "Japan", "Macau", "Mongolia", "North Korea",
    "South Korea", "Taiwan",
  ],
  "South & Central Asia": [
    "Afghanistan", "Bangladesh", "Bhutan", "India", "Kazakhstan",
    "Kyrgyzstan", "Maldives", "Nepal", "Pakistan", "Sri Lanka",
    "Tajikistan", "Turkmenistan", "Uzbekistan",
  ],
  Oceania: [
    "Australia", "Fiji", "French Polynesia", "Kiribati", "Marshall Islands",
    "Micronesia", "Nauru", "New Caledonia", "New Zealand", "Palau",
    "Papua New Guinea", "Samoa", "Solomon Islands", "Tonga", "Tuvalu",
    "Vanuatu",
  ],
  Europe: [
    "Albania", "Andorra", "Austria", "Belarus", "Belgium", "Bosnia and Herzegovina",
    "Bulgaria", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia",
    "Finland", "France", "Germany", "Greece", "Hungary", "Iceland",
    "Ireland", "Italy", "Latvia", "Liechtenstein", "Lithuania",
    "Luxembourg", "Malta", "Moldova", "Monaco", "Montenegro",
    "Netherlands", "North Macedonia", "Norway", "Poland", "Portugal",
    "Romania", "Russia", "San Marino", "Serbia", "Slovakia", "Slovenia",
    "Spain", "Sweden", "Switzerland", "Ukraine", "United Kingdom",
    "Vatican City",
  ],
  "North America": [
    "Canada", "Greenland", "Mexico", "United States",
  ],
  "Latin America & Caribbean": [
    "Antigua and Barbuda", "Argentina", "Aruba", "Bahamas", "Barbados",
    "Belize", "Bolivia", "Brazil", "Cayman Islands", "Chile", "Colombia",
    "Costa Rica", "Cuba", "Dominica", "Dominican Republic", "Ecuador",
    "El Salvador", "Grenada", "Guatemala", "Guyana", "Haiti", "Honduras",
    "Jamaica", "Nicaragua", "Panama", "Paraguay", "Peru",
    "Puerto Rico", "Saint Kitts and Nevis", "Saint Lucia",
    "Saint Vincent and the Grenadines", "Suriname", "Trinidad and Tobago",
    "Uruguay", "Venezuela",
  ],
  "Middle East & Africa": [
    "Algeria", "Angola", "Bahrain", "Benin", "Botswana", "Burkina Faso",
    "Burundi", "Cameroon", "Cape Verde", "Central African Republic",
    "Chad", "Comoros", "Democratic Republic of the Congo", "Djibouti",
    "Egypt", "Equatorial Guinea", "Eritrea", "Eswatini", "Ethiopia",
    "Gabon", "Gambia", "Ghana", "Guinea", "Guinea-Bissau", "Iran", "Iraq",
    "Israel", "Ivory Coast", "Jordan", "Kenya", "Kuwait", "Lebanon",
    "Lesotho", "Liberia", "Libya", "Madagascar", "Malawi", "Mali",
    "Mauritania", "Mauritius", "Morocco", "Mozambique", "Namibia", "Niger",
    "Nigeria", "Oman", "Palestine", "Qatar", "Republic of the Congo",
    "Rwanda", "Saudi Arabia", "Senegal", "Seychelles", "Sierra Leone",
    "Somalia", "South Africa", "South Sudan", "Sudan", "Syria", "Tanzania",
    "Togo", "Tunisia", "Turkey", "Uganda", "United Arab Emirates", "Yemen",
    "Zambia", "Zimbabwe",
  ],
};

export const COUNTRIES: Country[] = Object.entries(regionalCountries)
  .flatMap(([region, countries]) =>
    countries.map((name) => ({ name, region: region as Region })),
  )
  .sort((left, right) => left.name.localeCompare(right.name));

export function getRegionForCountry(country: string | null | undefined) {
  if (!country?.trim()) return null;
  const normalized = country.trim().toLowerCase();
  return COUNTRIES.find((item) => item.name.toLowerCase() === normalized)?.region ?? null;
}
