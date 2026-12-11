// Reference data used by the sandbox adapters and by search autocomplete.
// TripJack itself accepts IATA airport codes, so this list doubles as the live autocomplete source.

export interface Airport {
  code: string;
  city: string;
  name: string;
  country: string;
  lat: number;
  lng: number;
}

export const AIRPORTS: Airport[] = [
  { code: "DEL", city: "New Delhi", name: "Indira Gandhi International", country: "India", lat: 28.556, lng: 77.1 },
  { code: "BOM", city: "Mumbai", name: "Chhatrapati Shivaji Maharaj International", country: "India", lat: 19.089, lng: 72.865 },
  { code: "BLR", city: "Bengaluru", name: "Kempegowda International", country: "India", lat: 13.199, lng: 77.706 },
  { code: "HYD", city: "Hyderabad", name: "Rajiv Gandhi International", country: "India", lat: 17.24, lng: 78.429 },
  { code: "MAA", city: "Chennai", name: "Chennai International", country: "India", lat: 12.994, lng: 80.171 },
  { code: "CCU", city: "Kolkata", name: "Netaji Subhas Chandra Bose International", country: "India", lat: 22.654, lng: 88.447 },
  { code: "GOI", city: "Goa", name: "Dabolim", country: "India", lat: 15.381, lng: 73.831 },
  { code: "GOX", city: "Goa (North)", name: "Manohar International, Mopa", country: "India", lat: 15.744, lng: 73.861 },
  { code: "AMD", city: "Ahmedabad", name: "Sardar Vallabhbhai Patel International", country: "India", lat: 23.077, lng: 72.634 },
  { code: "PNQ", city: "Pune", name: "Pune International", country: "India", lat: 18.582, lng: 73.919 },
  { code: "COK", city: "Kochi", name: "Cochin International", country: "India", lat: 10.152, lng: 76.401 },
  { code: "JAI", city: "Jaipur", name: "Jaipur International", country: "India", lat: 26.824, lng: 75.812 },
  { code: "LKO", city: "Lucknow", name: "Chaudhary Charan Singh International", country: "India", lat: 26.761, lng: 80.889 },
  { code: "ATQ", city: "Amritsar", name: "Sri Guru Ram Dass Jee International", country: "India", lat: 31.709, lng: 74.797 },
  { code: "SXR", city: "Srinagar", name: "Sheikh ul-Alam International", country: "India", lat: 33.987, lng: 74.774 },
  { code: "IXL", city: "Leh", name: "Kushok Bakula Rimpochee", country: "India", lat: 34.135, lng: 77.546 },
  { code: "IXB", city: "Bagdogra", name: "Bagdogra International", country: "India", lat: 26.681, lng: 88.328 },
  { code: "GAU", city: "Guwahati", name: "Lokpriya Gopinath Bordoloi International", country: "India", lat: 26.106, lng: 91.585 },
  { code: "TRV", city: "Thiruvananthapuram", name: "Trivandrum International", country: "India", lat: 8.482, lng: 76.92 },
  { code: "IXC", city: "Chandigarh", name: "Chandigarh International", country: "India", lat: 30.673, lng: 76.788 },
  { code: "VNS", city: "Varanasi", name: "Lal Bahadur Shastri International", country: "India", lat: 25.452, lng: 82.859 },
  { code: "UDR", city: "Udaipur", name: "Maharana Pratap", country: "India", lat: 24.618, lng: 73.896 },
  { code: "IXZ", city: "Port Blair", name: "Veer Savarkar International", country: "India", lat: 11.641, lng: 92.729 },
  { code: "NAG", city: "Nagpur", name: "Dr. Babasaheb Ambedkar International", country: "India", lat: 21.092, lng: 79.047 },
  { code: "IDR", city: "Indore", name: "Devi Ahilya Bai Holkar", country: "India", lat: 22.722, lng: 75.801 },
  { code: "BBI", city: "Bhubaneswar", name: "Biju Patnaik International", country: "India", lat: 20.244, lng: 85.818 },
  { code: "DXB", city: "Dubai", name: "Dubai International", country: "UAE", lat: 25.253, lng: 55.365 },
  { code: "AUH", city: "Abu Dhabi", name: "Zayed International", country: "UAE", lat: 24.433, lng: 54.651 },
  { code: "SIN", city: "Singapore", name: "Changi", country: "Singapore", lat: 1.364, lng: 103.991 },
  { code: "BKK", city: "Bangkok", name: "Suvarnabhumi", country: "Thailand", lat: 13.69, lng: 100.75 },
  { code: "KUL", city: "Kuala Lumpur", name: "Kuala Lumpur International", country: "Malaysia", lat: 2.745, lng: 101.71 },
  { code: "DPS", city: "Bali", name: "Ngurah Rai International", country: "Indonesia", lat: -8.748, lng: 115.167 },
  { code: "MLE", city: "Malé", name: "Velana International", country: "Maldives", lat: 4.191, lng: 73.529 },
  { code: "CMB", city: "Colombo", name: "Bandaranaike International", country: "Sri Lanka", lat: 7.18, lng: 79.884 },
  { code: "KTM", city: "Kathmandu", name: "Tribhuvan International", country: "Nepal", lat: 27.697, lng: 85.359 },
  { code: "DOH", city: "Doha", name: "Hamad International", country: "Qatar", lat: 25.273, lng: 51.608 },
  { code: "LHR", city: "London", name: "Heathrow", country: "United Kingdom", lat: 51.47, lng: -0.454 },
  { code: "CDG", city: "Paris", name: "Charles de Gaulle", country: "France", lat: 49.01, lng: 2.548 },
  { code: "FRA", city: "Frankfurt", name: "Frankfurt am Main", country: "Germany", lat: 50.037, lng: 8.562 },
  { code: "JFK", city: "New York", name: "John F. Kennedy International", country: "USA", lat: 40.641, lng: -73.778 },
  { code: "SFO", city: "San Francisco", name: "San Francisco International", country: "USA", lat: 37.621, lng: -122.379 },
  { code: "SYD", city: "Sydney", name: "Kingsford Smith", country: "Australia", lat: -33.94, lng: 151.175 },
  { code: "NRT", city: "Tokyo", name: "Narita International", country: "Japan", lat: 35.772, lng: 140.393 },
  { code: "HKT", city: "Phuket", name: "Phuket International", country: "Thailand", lat: 8.113, lng: 98.317 },
];

export const AIRPORT_BY_CODE = Object.fromEntries(AIRPORTS.map((a) => [a.code, a]));

/** UTC offset in hours (December, i.e. northern winter) used to show correct local times in the sandbox. */
const COUNTRY_TZ: Record<string, number> = { India: 5.5, UAE: 4, Singapore: 8, Thailand: 7, Malaysia: 8, Indonesia: 8, Maldives: 5, "Sri Lanka": 5.5, Nepal: 5.75, Qatar: 3, "United Kingdom": 0, France: 1, Germany: 1, Japan: 9, Australia: 11 };
const AIRPORT_TZ: Record<string, number> = { JFK: -5, SFO: -8 };
export const tzOf = (code: string) => AIRPORT_TZ[code] ?? COUNTRY_TZ[AIRPORT_BY_CODE[code]?.country ?? "India"] ?? 5.5;
export const isDomestic = (a: string, b: string) =>
  AIRPORT_BY_CODE[a]?.country === "India" && AIRPORT_BY_CODE[b]?.country === "India";

export interface Airline {
  code: string;
  name: string;
  lcc: boolean;
  color: string; // brand-neutral tile colour used for the logo badge
  intl?: boolean;
  domestic?: boolean;
}

export const AIRLINES: Airline[] = [
  { code: "6E", name: "IndiGo", lcc: true, color: "#1d3a8a", domestic: true, intl: true },
  { code: "AI", name: "Air India", lcc: false, color: "#b91c1c", domestic: true, intl: true },
  { code: "IX", name: "Air India Express", lcc: true, color: "#c2410c", domestic: true, intl: true },
  { code: "QP", name: "Akasa Air", lcc: true, color: "#ea580c", domestic: true },
  { code: "SG", name: "SpiceJet", lcc: true, color: "#dc2626", domestic: true, intl: true },
  { code: "EK", name: "Emirates", lcc: false, color: "#991b1b", intl: true },
  { code: "QR", name: "Qatar Airways", lcc: false, color: "#5b2140", intl: true },
  { code: "SQ", name: "Singapore Airlines", lcc: false, color: "#1e3a5f", intl: true },
  { code: "EY", name: "Etihad Airways", lcc: false, color: "#8a6d3b", intl: true },
  { code: "TG", name: "Thai Airways", lcc: false, color: "#5b21b6", intl: true },
  { code: "BA", name: "British Airways", lcc: false, color: "#1e40af", intl: true },
  { code: "LH", name: "Lufthansa", lcc: false, color: "#0f2a4a", intl: true },
];
export const AIRLINE_BY_CODE = Object.fromEntries(AIRLINES.map((a) => [a.code, a]));

export interface City {
  code: string; // our id, mapped to TripJack city id in live mode
  name: string;
  state: string;
  country: string;
  tjCityId?: string;
  areas: string[];
  popular?: boolean;
  tagline: string;
  art: number; // illustration index
}

export const CITIES: City[] = [
  { code: "GOA", name: "Goa", state: "Goa", country: "India", areas: ["Calangute", "Candolim", "Baga", "Panjim", "Anjuna", "Palolem"], popular: true, tagline: "Beaches, shacks & sunsets", art: 0 },
  { code: "DEL", name: "New Delhi", state: "Delhi", country: "India", areas: ["Connaught Place", "Aerocity", "Karol Bagh", "Saket", "Paharganj"], popular: true, tagline: "Monuments & markets", art: 1 },
  { code: "BOM", name: "Mumbai", state: "Maharashtra", country: "India", areas: ["Bandra", "Andheri", "Colaba", "Juhu", "Powai", "Lower Parel"], popular: true, tagline: "The city that never sleeps", art: 2 },
  { code: "BLR", name: "Bengaluru", state: "Karnataka", country: "India", areas: ["Indiranagar", "Koramangala", "Whitefield", "MG Road", "Electronic City"], popular: true, tagline: "Gardens & startups", art: 3 },
  { code: "JAI", name: "Jaipur", state: "Rajasthan", country: "India", areas: ["MI Road", "Bani Park", "C-Scheme", "Amer", "Malviya Nagar"], popular: true, tagline: "The Pink City", art: 4 },
  { code: "UDR", name: "Udaipur", state: "Rajasthan", country: "India", areas: ["Lake Pichola", "Fateh Sagar", "City Palace", "Hiran Magri"], popular: true, tagline: "City of lakes", art: 5 },
  { code: "MNL", name: "Manali", state: "Himachal Pradesh", country: "India", areas: ["Old Manali", "Mall Road", "Solang", "Aleo"], popular: true, tagline: "Snow peaks & cedar forests", art: 6 },
  { code: "COK", name: "Kochi", state: "Kerala", country: "India", areas: ["Fort Kochi", "Marine Drive", "Ernakulam", "Kakkanad"], popular: true, tagline: "Gateway to the backwaters", art: 7 },
  { code: "HYD", name: "Hyderabad", state: "Telangana", country: "India", areas: ["Banjara Hills", "HITEC City", "Gachibowli", "Begumpet"], tagline: "Biryani & heritage", art: 8 },
  { code: "MAA", name: "Chennai", state: "Tamil Nadu", country: "India", areas: ["T Nagar", "Nungambakkam", "OMR", "Mylapore"], tagline: "Temples & Marina beach", art: 9 },
  { code: "CCU", name: "Kolkata", state: "West Bengal", country: "India", areas: ["Park Street", "Salt Lake", "New Town", "Ballygunge"], tagline: "City of joy", art: 10 },
  { code: "PNQ", name: "Pune", state: "Maharashtra", country: "India", areas: ["Koregaon Park", "Hinjewadi", "Viman Nagar", "Baner"], tagline: "Hills & heritage", art: 11 },
  { code: "DXB", name: "Dubai", state: "Dubai", country: "UAE", areas: ["Downtown", "Dubai Marina", "Deira", "Jumeirah", "Palm Jumeirah"], popular: true, tagline: "Skylines & desert dunes", art: 12 },
  { code: "SIN", name: "Singapore", state: "Singapore", country: "Singapore", areas: ["Marina Bay", "Orchard", "Sentosa", "Chinatown", "Little India"], popular: true, tagline: "Garden city", art: 13 },
  { code: "BKK", name: "Bangkok", state: "Bangkok", country: "Thailand", areas: ["Sukhumvit", "Silom", "Riverside", "Siam"], popular: true, tagline: "Street food & temples", art: 14 },
  { code: "DPS", name: "Bali", state: "Bali", country: "Indonesia", areas: ["Seminyak", "Ubud", "Kuta", "Nusa Dua", "Canggu"], popular: true, tagline: "Rice terraces & surf", art: 15 },
];
export const CITY_BY_CODE = Object.fromEntries(CITIES.map((c) => [c.code, c]));

export const HOTEL_BRAND_WORDS = {
  prefix: ["The", "Grand", "Hotel", "Casa", "Villa", "Royal", "Azure", "Saffron", "Lotus", "Juniper", "Monsoon", "Marigold", "Coral", "Cedar", "Ivory", "Indigo", "Sandstone", "Palm", "Tamarind"],
  core: ["Residency", "Retreat", "Suites", "Palace", "Inn", "Grand", "House", "Heritage", "Bay", "Courtyard", "Haveli", "Lodge", "Resort & Spa", "Boutique Hotel", "Stay", "Gardens"],
};

export const AMENITIES = ["Free Wi-Fi", "Pool", "Spa", "Gym", "Restaurant", "Bar", "Airport shuttle", "Parking", "Room service", "Kids' club", "Beach access", "Business centre", "Rooftop", "Pet friendly", "24h front desk", "Laundry"];

/** Search autocomplete helpers */
export function searchAirports(q: string, limit = 8) {
  const s = q.trim().toLowerCase();
  if (!s) return AIRPORTS.slice(0, limit);
  return AIRPORTS.filter(
    (a) => a.code.toLowerCase() === s || a.city.toLowerCase().includes(s) || a.name.toLowerCase().includes(s) || a.code.toLowerCase().startsWith(s),
  )
    .sort((a, b) => Number(b.code.toLowerCase() === s) - Number(a.code.toLowerCase() === s))
    .slice(0, limit);
}
export function searchCities(q: string, limit = 8) {
  const s = q.trim().toLowerCase();
  if (!s) return CITIES.slice(0, limit);
  return CITIES.filter((c) => c.name.toLowerCase().includes(s) || c.state.toLowerCase().includes(s) || c.code.toLowerCase() === s).slice(0, limit);
}
