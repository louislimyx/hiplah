export type ChapterLocation = {
  coords: [number, number];
  label: string;
  precision: "city" | "region" | "country";
};

type Place = {
  aliases: string[];
  coords: [number, number];
  label: string;
  countries?: string[];
};

const CITIES: Place[] = [
  p("Singapore|sg", "Singapore", 103.8198, 1.3521),
  p("Kuala Lumpur|kl", "Kuala Lumpur", 101.6869, 3.139, ["malaysia"]),
  p("Johor Bahru|jb", "Johor Bahru", 103.762, 1.4927, ["malaysia"]),
  p("Langkawi", "Langkawi", 99.851, 6.35, ["malaysia"]),
  p("George Town|Penang", "George Town", 100.3354, 5.4141, ["malaysia"]),
  p("Melbourne", "Melbourne", 144.9631, -37.8136, ["australia"]),
  p("Sydney", "Sydney", 151.2093, -33.8688, ["australia"]),
  p("Perth", "Perth", 115.8605, -31.9505, ["australia"]),
  p("Torquay", "Torquay", 144.325, -38.3309, ["australia"]),
  p("Brisbane", "Brisbane", 153.0251, -27.4698, ["australia"]),
  p("Adelaide", "Adelaide", 138.6007, -34.9285, ["australia"]),
  p("Darwin", "Darwin", 130.8456, -12.4634, ["australia"]),
  p("Auckland", "Auckland", 174.7633, -36.8485, ["new zealand"]),
  p("Queenstown", "Queenstown", 168.6626, -45.0312, ["new zealand"]),
  p("Tokyo", "Tokyo", 139.6917, 35.6895, ["japan"]),
  p("Osaka", "Osaka", 135.5023, 34.6937, ["japan"]),
  p("Kyoto", "Kyoto", 135.7681, 35.0116, ["japan"]),
  p("Sapporo", "Sapporo", 141.3545, 43.0618, ["japan"]),
  p("Seoul", "Seoul", 126.978, 37.5665, ["south korea"]),
  p("Busan", "Busan", 129.0756, 35.1796, ["south korea"]),
  p("Taipei", "Taipei", 121.5654, 25.033, ["taiwan"]),
  p("Hong Kong|hk", "Hong Kong", 114.1694, 22.3193),
  p("Bangkok", "Bangkok", 100.5018, 13.7563, ["thailand"]),
  p("Chiang Mai", "Chiang Mai", 98.9853, 18.7883, ["thailand"]),
  p("Phuket", "Phuket", 98.3923, 7.8804, ["thailand"]),
  p("Ho Chi Minh City|Saigon", "Ho Chi Minh City", 106.6297, 10.8231, ["vietnam"]),
  p("Hanoi", "Hanoi", 105.8342, 21.0278, ["vietnam"]),
  p("Da Nang", "Da Nang", 108.2022, 16.0544, ["vietnam"]),
  p("Shanghai", "Shanghai", 121.4737, 31.2304, ["china"]),
  p("Beijing|Peking", "Beijing", 116.4074, 39.9042, ["china"]),
  p("Chengdu", "Chengdu", 104.0665, 30.5728, ["china"]),
  p("Chongqing", "Chongqing", 106.5516, 29.563, ["china"]),
  p("Xi'an|Xian", "Xi'an", 108.9398, 34.3416, ["china"]),
  p("Guilin", "Guilin", 110.2991, 25.2742, ["china"]),
  p("Yangshuo", "Yangshuo", 110.4966, 24.7784, ["china"]),
  p("Hohhot", "Hohhot", 111.67, 40.8183, ["china"]),
  p("Guangzhou", "Guangzhou", 113.2644, 23.1291, ["china"]),
  p("Shenzhen", "Shenzhen", 114.0579, 22.5431, ["china"]),
  p("Lhasa", "Lhasa", 91.1721, 29.652, ["china"]),
  p("Ulaanbaatar|Ulan Bator", "Ulaanbaatar", 106.9057, 47.8864, ["mongolia"]),
  p("Almaty", "Almaty", 76.9457, 43.222, ["kazakhstan"]),
  p("Astana|Nur Sultan", "Astana", 71.4272, 51.1605, ["kazakhstan"]),
  p("Bishkek", "Bishkek", 74.5698, 42.8746, ["kyrgyzstan"]),
  p("Karakol", "Karakol", 78.3936, 42.4907, ["kyrgyzstan"]),
  p("Delhi|New Delhi", "New Delhi", 77.209, 28.6139, ["india"]),
  p("Mumbai", "Mumbai", 72.8777, 19.076, ["india"]),
  p("Bengaluru|Bangalore", "Bengaluru", 77.5946, 12.9716, ["india"]),
  p("Kathmandu", "Kathmandu", 85.324, 27.7172, ["nepal"]),
  p("Colombo", "Colombo", 79.8612, 6.9271, ["sri lanka"]),
  p("Jakarta", "Jakarta", 106.8456, -6.2088, ["indonesia"]),
  p("Bali|Denpasar", "Bali", 115.1889, -8.4095, ["indonesia"]),
  p("Lombok", "Lombok", 116.3249, -8.6509, ["indonesia"]),
  p("Manila", "Manila", 120.9842, 14.5995, ["philippines"]),
  p("Cebu", "Cebu", 123.8854, 10.3157, ["philippines"]),
  p("Dubai", "Dubai", 55.2708, 25.2048, ["united arab emirates"]),
  p("Doha", "Doha", 51.531, 25.2854, ["qatar"]),
  p("Istanbul", "Istanbul", 28.9784, 41.0082, ["turkey"]),
  p("London", "London", -0.1276, 51.5072, ["united kingdom"]),
  p("Edinburgh", "Edinburgh", -3.1883, 55.9533, ["united kingdom"]),
  p("Paris", "Paris", 2.3522, 48.8566, ["france"]),
  p("Nice", "Nice", 7.262, 43.7102, ["france"]),
  p("Athens", "Athens", 23.7275, 37.9838, ["greece"]),
  p("Santorini", "Santorini", 25.4615, 36.3932, ["greece"]),
  p("Rome", "Rome", 12.4964, 41.9028, ["italy"]),
  p("Milan", "Milan", 9.19, 45.4642, ["italy"]),
  p("Florence", "Florence", 11.2558, 43.7696, ["italy"]),
  p("Venice", "Venice", 12.3155, 45.4408, ["italy"]),
  p("Zurich", "Zurich", 8.5417, 47.3769, ["switzerland"]),
  p("Geneva", "Geneva", 6.1432, 46.2044, ["switzerland"]),
  p("Amsterdam", "Amsterdam", 4.9041, 52.3676, ["netherlands"]),
  p("Berlin", "Berlin", 13.405, 52.52, ["germany"]),
  p("Munich", "Munich", 11.582, 48.1351, ["germany"]),
  p("Barcelona", "Barcelona", 2.1734, 41.3851, ["spain"]),
  p("Madrid", "Madrid", -3.7038, 40.4168, ["spain"]),
  p("Lisbon", "Lisbon", -9.1393, 38.7223, ["portugal"]),
  p("Vienna", "Vienna", 16.3738, 48.2082, ["austria"]),
  p("Prague", "Prague", 14.4378, 50.0755, ["czechia"]),
  p("Budapest", "Budapest", 19.0402, 47.4979, ["hungary"]),
  p("Copenhagen", "Copenhagen", 12.5683, 55.6761, ["denmark"]),
  p("Stockholm", "Stockholm", 18.0686, 59.3293, ["sweden"]),
  p("Oslo", "Oslo", 10.7522, 59.9139, ["norway"]),
  p("Reykjavik", "Reykjavik", -21.9426, 64.1466, ["iceland"]),
  p("Helsinki", "Helsinki", 24.9384, 60.1699, ["finland"]),
  p("New York|New York City|NYC", "New York", -74.006, 40.7128, ["united states"]),
  p("San Francisco|sf", "San Francisco", -122.4194, 37.7749, ["united states"]),
  p("Los Angeles|la", "Los Angeles", -118.2437, 34.0522, ["united states"]),
  p("Seattle", "Seattle", -122.3321, 47.6062, ["united states"]),
  p("Chicago", "Chicago", -87.6298, 41.8781, ["united states"]),
  p("Boston", "Boston", -71.0589, 42.3601, ["united states"]),
  p("Miami", "Miami", -80.1918, 25.7617, ["united states"]),
  p("Honolulu", "Honolulu", -157.8583, 21.3069, ["united states"]),
  p("Vancouver", "Vancouver", -123.1207, 49.2827, ["canada"]),
  p("Toronto", "Toronto", -79.3832, 43.6532, ["canada"]),
  p("Montreal", "Montreal", -73.5673, 45.5019, ["canada"]),
  p("Mexico City", "Mexico City", -99.1332, 19.4326, ["mexico"]),
  p("Havana", "Havana", -82.3666, 23.1136, ["cuba"]),
  p("Lima", "Lima", -77.0428, -12.0464, ["peru"]),
  p("Cusco", "Cusco", -71.9675, -13.5319, ["peru"]),
  p("Bogota", "Bogota", -74.0721, 4.711, ["colombia"]),
  p("Buenos Aires", "Buenos Aires", -58.3816, -34.6037, ["argentina"]),
  p("Santiago", "Santiago", -70.6693, -33.4489, ["chile"]),
  p("Rio de Janeiro|Rio", "Rio de Janeiro", -43.1729, -22.9068, ["brazil"]),
  p("Sao Paulo", "Sao Paulo", -46.6333, -23.5505, ["brazil"]),
  p("Cape Town", "Cape Town", 18.4241, -33.9249, ["south africa"]),
  p("Johannesburg", "Johannesburg", 28.0473, -26.2041, ["south africa"]),
  p("Marrakesh|Marrakech", "Marrakesh", -7.9811, 31.6295, ["morocco"]),
  p("Cairo", "Cairo", 31.2357, 30.0444, ["egypt"]),
  p("Nairobi", "Nairobi", 36.8219, -1.2921, ["kenya"]),
  p("Zanzibar", "Zanzibar", 39.2026, -6.1659, ["tanzania"]),
  p("Accra", "Accra", -0.187, 5.6037, ["ghana"]),
  p("Lagos", "Lagos", 3.3792, 6.5244, ["nigeria"]),
];

const REGIONS: Place[] = [
  p("Victoria", "Victoria", 144.7852, -37.0201, ["australia"]),
  p("Western Australia|WA", "Western Australia", 121.6283, -26.3, ["australia"]),
  p("New South Wales|NSW", "New South Wales", 147.144, -32.0, ["australia"]),
  p("Queensland", "Queensland", 144.0, -21.9, ["australia"]),
  p("Guangxi", "Guangxi", 108.3208, 23.7248, ["china"]),
  p("Inner Mongolia", "Inner Mongolia", 112.0, 43.8, ["china"]),
  p("Hokkaido", "Hokkaido", 142.8635, 43.2203, ["japan"]),
  p("Tuscany", "Tuscany", 11.2486, 43.7711, ["italy"]),
  p("Bavaria", "Bavaria", 11.4, 48.9, ["germany"]),
  p("California|CA", "California", -119.4179, 36.7783, ["united states"]),
  p("New York State", "New York State", -74.2179, 43.2994, ["united states"]),
  p("Ontario", "Ontario", -85.3232, 51.2538, ["canada"]),
  p("British Columbia|BC", "British Columbia", -127.6476, 53.7267, ["canada"]),
  p("South Island", "South Island", 169.0, -44.0, ["new zealand"]),
];

const COUNTRIES: Place[] = [
  p("SG|Singapore", "Singapore", 103.8198, 1.3521),
  p("MY|Malaysia", "Malaysia", 101.9758, 4.2105),
  p("AU|Australia", "Australia", 133.7751, -25.2744),
  p("NZ|New Zealand", "New Zealand", 174.886, -40.9006),
  p("JP|Japan", "Japan", 138.2529, 36.2048),
  p("KR|South Korea|Republic of Korea|Korea", "South Korea", 127.7669, 35.9078),
  p("KP|North Korea", "North Korea", 127.5101, 40.3399),
  p("TW|Taiwan", "Taiwan", 120.9605, 23.6978),
  p("HK|Hong Kong", "Hong Kong", 114.1694, 22.3193),
  p("CN|China|PRC", "China", 104.1954, 35.8617),
  p("VN|Vietnam", "Vietnam", 108.2772, 14.0583),
  p("TH|Thailand", "Thailand", 100.9925, 15.87),
  p("ID|Indonesia", "Indonesia", 113.9213, -0.7893),
  p("PH|Philippines", "Philippines", 121.774, 12.8797),
  p("KH|Cambodia", "Cambodia", 104.991, 12.5657),
  p("LA|Laos", "Laos", 102.4955, 19.8563),
  p("MM|Myanmar|Burma", "Myanmar", 95.956, 21.9162),
  p("BN|Brunei", "Brunei", 114.7277, 4.5353),
  p("TL|Timor Leste|East Timor", "Timor-Leste", 125.7275, -8.8742),
  p("IN|India", "India", 78.9629, 20.5937),
  p("LK|Sri Lanka", "Sri Lanka", 80.7718, 7.8731),
  p("NP|Nepal", "Nepal", 84.124, 28.3949),
  p("MN|Mongolia", "Mongolia", 103.8467, 46.8625),
  p("KZ|Kazakhstan", "Kazakhstan", 66.9237, 48.0196),
  p("KG|Kyrgyzstan", "Kyrgyzstan", 74.7661, 41.2044),
  p("UZ|Uzbekistan", "Uzbekistan", 64.5853, 41.3775),
  p("TJ|Tajikistan", "Tajikistan", 71.2761, 38.861),
  p("TM|Turkmenistan", "Turkmenistan", 59.5563, 38.9697),
  p("AF|Afghanistan", "Afghanistan", 67.71, 33.9391),
  p("PK|Pakistan", "Pakistan", 69.3451, 30.3753),
  p("BD|Bangladesh", "Bangladesh", 90.3563, 23.685),
  p("BT|Bhutan", "Bhutan", 90.4336, 27.5142),
  p("IR|Iran", "Iran", 53.688, 32.4279),
  p("IQ|Iraq", "Iraq", 43.6793, 33.2232),
  p("IL|Israel", "Israel", 34.8516, 31.0461),
  p("JO|Jordan", "Jordan", 36.2384, 30.5852),
  p("LB|Lebanon", "Lebanon", 35.8623, 33.8547),
  p("SA|Saudi Arabia", "Saudi Arabia", 45.0792, 23.8859),
  p("QA|Qatar", "Qatar", 51.1839, 25.3548),
  p("OM|Oman", "Oman", 55.9754, 21.4735),
  p("KW|Kuwait", "Kuwait", 47.4818, 29.3117),
  p("YE|Yemen", "Yemen", 48.5164, 15.5527),
  p("AE|UAE|United Arab Emirates", "United Arab Emirates", 53.8478, 23.4241),
  p("TR|Turkey", "Turkey", 35.2433, 38.9637),
  p("GB|UK|United Kingdom|Great Britain|England", "United Kingdom", -3.436, 55.3781),
  p("FR|France", "France", 2.2137, 46.2276),
  p("GR|Greece", "Greece", 21.8243, 39.0742),
  p("IT|Italy", "Italy", 12.5674, 41.8719),
  p("CH|Switzerland", "Switzerland", 8.2275, 46.8182),
  p("DE|Germany", "Germany", 10.4515, 51.1657),
  p("ES|Spain", "Spain", -3.7492, 40.4637),
  p("PT|Portugal", "Portugal", -8.2245, 39.3999),
  p("NL|Netherlands|Holland", "Netherlands", 5.2913, 52.1326),
  p("BE|Belgium", "Belgium", 4.4699, 50.5039),
  p("AT|Austria", "Austria", 14.5501, 47.5162),
  p("CZ|Czechia|Czech Republic", "Czechia", 15.473, 49.8175),
  p("HU|Hungary", "Hungary", 19.5033, 47.1625),
  p("PL|Poland", "Poland", 19.1451, 51.9194),
  p("UA|Ukraine", "Ukraine", 31.1656, 48.3794),
  p("BY|Belarus", "Belarus", 27.9534, 53.7098),
  p("RO|Romania", "Romania", 24.9668, 45.9432),
  p("BG|Bulgaria", "Bulgaria", 25.4858, 42.7339),
  p("HR|Croatia", "Croatia", 15.2, 45.1),
  p("SI|Slovenia", "Slovenia", 14.9955, 46.1512),
  p("SK|Slovakia", "Slovakia", 19.699, 48.669),
  p("RS|Serbia", "Serbia", 21.0059, 44.0165),
  p("BA|Bosnia and Herzegovina|Bosnia", "Bosnia and Herzegovina", 17.6791, 43.9159),
  p("AL|Albania", "Albania", 20.1683, 41.1533),
  p("EE|Estonia", "Estonia", 25.0136, 58.5953),
  p("LV|Latvia", "Latvia", 24.6032, 56.8796),
  p("LT|Lithuania", "Lithuania", 23.8813, 55.1694),
  p("GE|Georgia", "Georgia", 43.3569, 42.3154),
  p("AM|Armenia", "Armenia", 45.0382, 40.0691),
  p("AZ|Azerbaijan", "Azerbaijan", 47.5769, 40.1431),
  p("IE|Ireland", "Ireland", -8.2439, 53.4129),
  p("DK|Denmark", "Denmark", 9.5018, 56.2639),
  p("NO|Norway", "Norway", 8.4689, 60.472),
  p("SE|Sweden", "Sweden", 18.6435, 60.1282),
  p("FI|Finland", "Finland", 25.7482, 61.9241),
  p("IS|Iceland", "Iceland", -19.0208, 64.9631),
  p("RU|Russia", "Russia", 105.3188, 61.524),
  p("US|USA|United States|United States of America", "United States", -95.7129, 37.0902),
  p("CA|Canada", "Canada", -106.3468, 56.1304),
  p("MX|Mexico", "Mexico", -102.5528, 23.6345),
  p("CU|Cuba", "Cuba", -77.7812, 21.5218),
  p("HT|Haiti", "Haiti", -72.2852, 18.9712),
  p("DO|Dominican Republic", "Dominican Republic", -70.1627, 18.7357),
  p("GT|Guatemala", "Guatemala", -90.2308, 15.7835),
  p("CR|Costa Rica", "Costa Rica", -83.7534, 9.7489),
  p("PA|Panama", "Panama", -80.7821, 8.538),
  p("BR|Brazil", "Brazil", -51.9253, -14.235),
  p("AR|Argentina", "Argentina", -63.6167, -38.4161),
  p("CL|Chile", "Chile", -71.543, -35.6751),
  p("PE|Peru", "Peru", -75.0152, -9.19),
  p("CO|Colombia", "Colombia", -74.2973, 4.5709),
  p("BO|Bolivia", "Bolivia", -63.5887, -16.2902),
  p("UY|Uruguay", "Uruguay", -55.7658, -32.5228),
  p("ZA|South Africa", "South Africa", 22.9375, -30.5595),
  p("EG|Egypt", "Egypt", 30.8025, 26.8206),
  p("MA|Morocco", "Morocco", -7.0926, 31.7917),
  p("KE|Kenya", "Kenya", 37.9062, -0.0236),
  p("TZ|Tanzania", "Tanzania", 34.8888, -6.369),
  p("ET|Ethiopia", "Ethiopia", 40.4897, 9.145),
  p("NG|Nigeria", "Nigeria", 8.6753, 9.082),
  p("GH|Ghana", "Ghana", -1.0232, 7.9465),
  p("SN|Senegal", "Senegal", -14.4524, 14.4974),
  p("TN|Tunisia", "Tunisia", 9.5375, 33.8869),
  p("DZ|Algeria", "Algeria", 1.6596, 28.0339),
  p("NA|Namibia", "Namibia", 17.0832, -22.9576),
  p("BW|Botswana", "Botswana", 24.6849, -22.3285),
  p("ZW|Zimbabwe", "Zimbabwe", 29.1549, -19.0154),
  p("MZ|Mozambique", "Mozambique", 35.5296, -18.6657),
  p("ZM|Zambia", "Zambia", 27.8493, -13.1339),
  p("AO|Angola", "Angola", 17.8739, -11.2027),
  p("CM|Cameroon", "Cameroon", 12.3547, 7.3697),
  p("UG|Uganda", "Uganda", 32.2903, 1.3733),
  p("RW|Rwanda", "Rwanda", 29.8739, -1.9403),
  p("SD|Sudan", "Sudan", 30.2176, 12.8628),
  p("LY|Libya", "Libya", 17.2283, 26.3351),
  p("MG|Madagascar", "Madagascar", 46.8691, -18.7669),
];

export function resolveChapterGeo(input: {
  city?: string | null;
  region?: string | null;
  country?: string | null;
}): ChapterLocation | null {
  const city = normalize(input.city);
  const region = normalize(input.region);
  const countryCandidates = (input.country ?? "")
    .split(",")
    .map((part) => normalize(part))
    .filter(Boolean);
  const country = countryCandidates[0] ?? "";

  const matchedCity = CITIES.find(
    (place) =>
      place.aliases.includes(city) &&
      (countryCandidates.length === 0 ||
        !place.countries ||
        place.countries.some((candidate) =>
          countryCandidates.some((c) => aliasesForCountry(c).includes(candidate)),
        )),
  );
  if (matchedCity) return toLocation(matchedCity, "city");

  const matchedRegion = REGIONS.find(
    (place) =>
      place.aliases.includes(region) &&
      (countryCandidates.length === 0 ||
        !place.countries ||
        place.countries.some((candidate) =>
          countryCandidates.some((c) => aliasesForCountry(c).includes(candidate)),
        )),
  );
  if (matchedRegion) return toLocation(matchedRegion, "region");

  for (const candidate of countryCandidates) {
    const matchedCountry = COUNTRIES.find((place) =>
      place.aliases.includes(candidate),
    );
    if (matchedCountry) return toLocation(matchedCountry, "country");
  }
  const matchedCountry = COUNTRIES.find((place) =>
    place.aliases.includes(country),
  );
  return matchedCountry ? toLocation(matchedCountry, "country") : null;
}

function p(
  aliases: string,
  label: string,
  lon: number,
  lat: number,
  countries?: string[],
): Place {
  return {
    aliases: aliases.split("|").map(normalize),
    label,
    coords: [lon, lat],
    countries: countries?.map(normalize),
  };
}

function toLocation(place: Place, precision: ChapterLocation["precision"]) {
  return { coords: place.coords, label: place.label, precision };
}

function normalize(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function aliasesForCountry(country: string) {
  const match = COUNTRIES.find((place) => place.aliases.includes(country));
  return match
    ? [normalize(match.label), ...match.aliases]
    : [country];
}
