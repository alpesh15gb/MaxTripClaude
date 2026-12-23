// Rebuilds the worldwide airport list in src/lib/airports/ from public domain data.
//
//   node scripts/build-airports.mjs <airports.csv> <tz-lookup folder>
//
// airports.csv: https://ourairports.com/data/ (public domain)
// tz-lookup:    the unpacked npm package @photostructure/tz-lookup (CC0). Used here only, never by the site.
//
// Keeps every airport with an airline code and scheduled flights. The names of the airports people
// search most are written by hand in src/lib/providers/mock/data.ts, and those are left out here.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const [csvPath, tzPath] = process.argv.slice(2);
if (!csvPath || !tzPath) {
  console.error("Usage: node scripts/build-airports.mjs <airports.csv> <tz-lookup folder>");
  process.exit(1);
}
const tzOf = createRequire(import.meta.url)(resolve(tzPath));

/** Small CSV reader: quoted fields, doubled quotes. */
function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  const head = rows.shift();
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

// Indian airports with regional (UDAN) flights that the data marks as having none.
const ALSO = new Set("RQY SSE SXV IXX PYG COH IXW IXT RRK RUP TEI ZER BKB BUP LUH SLV TNI PYB AZH HRH CWK VDY KBK DPP NVY".split(" "));

// The data names the town an airport stands in. These are the names travellers look for.
const CITY = {
  // India
  AYJ: "Ayodhya", SDW: "Sindhudurg", HGI: "Itanagar", DXN: "Noida (Delhi NCR)", IXU: "Chhatrapati Sambhajinagar (Aurangabad)", IXG: "Belagavi", HBX: "Hubballi", LTU: "Latur", SAG: "Shirdi", JRG: "Jharsuguda", TEZ: "Tezpur", AJL: "Aizawl", UKE: "Utkela", IXD: "Prayagraj", KUU: "Kullu Manali", DED: "Dehradun", HDO: "Ghaziabad (Hindon)", DHM: "Dharamshala (Kangra)", JSA: "Jaisalmer", KQH: "Kishangarh (Ajmer)", CCJ: "Kozhikode", KJB: "Kurnool", MYQ: "Mysuru", PNY: "Puducherry", RJA: "Rajahmundry", TCR: "Thoothukudi", HWR: "Ludhiana (Halwara)", AIP: "Jalandhar (Adampur)", RDP: "Durgapur", IXI: "North Lakhimpur", RQY: "Shivamogga", SSE: "Solapur", SXV: "Salem", IXX: "Bidar", PYG: "Gangtok (Pakyong)", COH: "Cooch Behar", IXW: "Jamshedpur", IXT: "Pasighat", RRK: "Rourkela", RUP: "Dhubri (Rupsi)", TEI: "Tezu", ZER: "Ziro", BKB: "Bikaner", BUP: "Bathinda", LUH: "Ludhiana", SLV: "Shimla", TNI: "Satna", PYB: "Jeypore", AZH: "Azamgarh", HRH: "Aligarh", CWK: "Chitrakoot", VDY: "Vidyanagar", KBK: "Kushinagar", DPP: "Datia", NVY: "Neyveli", AGX: "Lakshadweep (Agatti)",
  // Africa
  DJE: "Djerba", HLA: "Johannesburg", MRU: "Mauritius", RUN: "Réunion (Saint-Denis)", SEZ: "Mahé, Seychelles", PRI: "Praslin, Seychelles", LLW: "Lilongwe", ENU: "Enugu", ILR: "Ilorin", OUD: "Oujda", BEM: "Beni Mellal", EUN: "Laayoune", SID: "Sal", BVC: "Boa Vista", VXE: "São Vicente", JRO: "Kilimanjaro (Arusha)", SHO: "Manzini", MQP: "Mbombela (Kruger)", GDQ: "Gondar", CCE: "Cairo (Capital)", SPX: "Cairo (Sphinx)", ASV: "Amboseli", NYK: "Nanyuki", MZI: "Mopti", HAH: "Moroni", TKD: "Takoradi", QRW: "Warri", KIH: "Kish", FNA: "Freetown", NBJ: "Luanda", ADD: "Addis Ababa",
  // Europe
  BRU: "Brussels", CRL: "Brussels (Charleroi)", OST: "Ostend", LGG: "Liège", FMO: "Münster", CGN: "Cologne", LEJ: "Leipzig", PAD: "Paderborn", FKB: "Karlsruhe / Baden-Baden", KSF: "Kassel", HHN: "Frankfurt (Hahn)", NRN: "Düsseldorf (Weeze)", FMM: "Memmingen (Munich West)", IOM: "Isle of Man", EMA: "Nottingham (East Midlands)", EDI: "Edinburgh", NOC: "Knock", KIR: "Kerry", EVE: "Harstad/Narvik", KRK: "Kraków", WMI: "Warsaw (Modlin)", NYO: "Stockholm (Skavsta)", VST: "Stockholm (Västerås)", BMA: "Stockholm", ARN: "Stockholm", OSL: "Oslo", TRF: "Oslo (Torp)", LTN: "London", STN: "London", LGW: "London", LCY: "London", SEN: "London (Southend)", MAN: "Manchester", BHX: "Birmingham", LPL: "Liverpool", LBA: "Leeds", NCL: "Newcastle", GLA: "Glasgow", PIK: "Glasgow (Prestwick)", MME: "Teesside", HUY: "Humberside", LDY: "Derry", OBN: "Oban", SYY: "Stornoway", BEB: "Benbecula", BRR: "Barra", TRE: "Tiree", LSI: "Shetland (Sumburgh)", KOI: "Orkney (Kirkwall)", GCI: "Guernsey", JER: "Jersey", ACI: "Alderney", HEL: "Helsinki", JYV: "Jyväskylä", BLE: "Borlänge", KRF: "Kramfors", RNN: "Bornholm", LYR: "Svalbard (Longyearbyen)", BDU: "Bardufoss", SZY: "Olsztyn", IEG: "Zielona Góra", TIA: "Tirana", ZAG: "Zagreb", LJU: "Ljubljana", OSR: "Ostrava", OTP: "Bucharest", BBU: "Bucharest", BNX: "Banja Luka", TZL: "Tuzla", SKP: "Skopje", ECN: "Nicosia (Ercan)", ATH: "Athens", EFL: "Kefalonia", CFU: "Corfu", CHQ: "Chania (Crete)", HER: "Heraklion (Crete)", JSH: "Sitia (Crete)", JTR: "Santorini", ZTH: "Zakynthos", PVK: "Preveza / Lefkada", AXD: "Alexandroupoli", MLA: "Malta", GRZ: "Graz", LUG: "Lugano", ACH: "St. Gallen", BSL: "Basel / Mulhouse", 
  LYS: "Lyon", MRS: "Marseille", NCE: "Nice", LIL: "Lille", ORY: "Paris", BVA: "Paris (Beauvais)", RNS: "Rennes", TLS: "Toulouse", MPL: "Montpellier", BIQ: "Biarritz", ETZ: "Metz / Nancy", LPY: "Le Puy", TLN: "Toulon", FNI: "Nîmes", TUF: "Tours", PUF: "Pau", LIG: "Limoges", PIS: "Poitiers", PGF: "Perpignan", LDE: "Lourdes / Tarbes", DOL: "Deauville",
  MXP: "Milan", LIN: "Milan", BGY: "Milan (Bergamo)", TRN: "Turin", GOA: "Genoa", VRN: "Verona", VBS: "Brescia", VCE: "Venice", TSF: "Venice (Treviso)", FCO: "Rome", CIA: "Rome", NAP: "Naples", FLR: "Florence", TRS: "Trieste", AOI: "Ancona", CRV: "Crotone", CUF: "Cuneo", EBA: "Elba", PSA: "Pisa",
  OVD: "Asturias (Oviedo)", MAH: "Menorca", PMI: "Mallorca (Palma)", IBZ: "Ibiza", RMU: "Murcia", FUE: "Fuerteventura", ACE: "Lanzarote", LPA: "Gran Canaria (Las Palmas)", TFS: "Tenerife (South)", TFN: "Tenerife (North)", SPC: "La Palma", GMZ: "La Gomera", LCG: "A Coruña", LEN: "León", EAS: "San Sebastián", VIT: "Vitoria", FNC: "Madeira (Funchal)", PXO: "Porto Santo", PDL: "Azores (Ponta Delgada)", SMA: "Santa Maria (Azores)", TER: "Terceira (Azores)", FLW: "Flores (Azores)", GRW: "Graciosa (Azores)", SJZ: "São Jorge (Azores)", FAO: "Faro (Algarve)",
  BAY: "Baia Mare", TGM: "Târgu Mureș", GHV: "Brașov", SOB: "Hévíz (Balaton)", BWK: "Brač", ADB: "Izmir", SAW: "Istanbul", IST: "Istanbul", COV: "Adana / Mersin", EDO: "Balıkesir (Edremit)", HTY: "Hatay", KZR: "Kütahya (Zafer)", BJV: "Bodrum", ASR: "Kayseri", NAV: "Nevşehir (Cappadocia)", KEF: "Reykjavík (Keflavík)", RKV: "Reykjavík",
  // Middle East and Central Asia
  DWC: "Dubai", RKT: "Ras Al Khaimah", MCT: "Muscat", DMM: "Dammam", ELQ: "Al Qassim (Buraidah)", HOF: "Al Ahsa (Hofuf)", NUM: "Neom", RSI: "Red Sea", BAH: "Bahrain", KWI: "Kuwait City", ISB: "Islamabad", GWD: "Gwadar", EBL: "Erbil", HEA: "Herat", SCT: "Socotra", GSM: "Qeshm", IKU: "Issyk-Kul", HSA: "Turkistan", KUT: "Kutaisi", UKK: "Oskemen", TAZ: "Dashoguz", SDG: "Sanandaj", KHD: "Khorramabad",
  // Russia
  VVO: "Vladivostok", IAR: "Yaroslavl", ULY: "Ulyanovsk", IGT: "Magas", MRV: "Mineralnye Vody", ARH: "Arkhangelsk", PWE: "Pevek",
  // East Asia
  ICN: "Seoul", GMP: "Seoul", YNY: "Yangyang", MWX: "Muan", NGO: "Nagoya", NKM: "Nagoya (Komaki)", CTS: "Sapporo", OKD: "Sapporo (Okadama)", KIX: "Osaka", ITM: "Osaka", UKB: "Kobe (Osaka)", HND: "Tokyo", IBR: "Ibaraki", FSZ: "Shizuoka (Mt. Fuji)", KCZ: "Kochi (Shikoku)", SDJ: "Sendai", AKJ: "Asahikawa", MMB: "Memanbetsu", FUJ: "Fukue", OKE: "Okinoerabu", TKN: "Tokunoshima", OKI: "Oki Islands", NTQ: "Noto", IWJ: "Iwami", GAJ: "Yamagata", FKS: "Fukushima", ONJ: "Odate / Noshiro", TJH: "Toyooka", MFM: "Macau", TPE: "Taipei", TSA: "Taipei", MZG: "Penghu (Magong)", KNH: "Kinmen", CYI: "Chiayi", LZN: "Matsu (Nangan)", MFK: "Matsu (Beigan)", OKA: "Okinawa (Naha)",
  XNN: "Xining", JHG: "Xishuangbanna (Jinghong)", LXA: "Lhasa", JNH: "Jiaxing", DDR: "Shigatse (Tingri)", RKZ: "Shigatse", JGS: "Jinggangshan (Ji'an)", SWA: "Jieyang / Shantou", FUG: "Fuyang", CHG: "Chaoyang", DIG: "Shangri-La", LUM: "Mangshi (Dehong)", TCZ: "Tengchong", JZH: "Jiuzhaigou", KGT: "Kangding", DCY: "Daocheng", XIC: "Xichang", KHG: "Kashgar", YIN: "Yining", LZY: "Nyingchi", NGQ: "Ngari", WUZ: "Wuzhou", CQW: "Chongqing (Wulong)", CNI: "Changhai", HTT: "Huatugou", LCX: "Longyan", CWJ: "Cangyuan", JMJ: "Lancang", YSQ: "Songyuan", DTU: "Wudalianchi", LZG: "Langzhong", LLB: "Libo", BAR: "Qionghai (Bo'ao)", SQJ: "Sanming", GXH: "Xiahe",
  // South and South-East Asia
  CXR: "Nha Trang", UIH: "Quy Nhon", KOS: "Sihanoukville", SAI: "Siem Reap", DSY: "Dara Sakor", USM: "Koh Samui", TDX: "Trat", NYT: "Nay Pyi Taw", RGN: "Yangon", MGZ: "Myeik", BWA: "Bhairahawa (Lumbini)", LUA: "Lukla (Everest)", CXB: "Cox's Bazar", CGP: "Chattogram", JSR: "Jashore", KCT: "Koggala (Galle)", BOR: "Bokeo", CGK: "Jakarta", HLP: "Jakarta", LOP: "Lombok", KNO: "Medan", DJJ: "Jayapura", BDJ: "Banjarmasin", LBJ: "Labuan Bajo (Komodo)", SOC: "Solo (Surakarta)", YIA: "Yogyakarta", BTH: "Batam", BWX: "Banyuwangi", TJG: "Tanjung", BEJ: "Berau", TNJ: "Tanjung Pinang (Bintan)", MEQ: "Meulaboh", NAH: "Sangihe (Naha)", PSU: "Putussibau", PDO: "Pendopo", RTG: "Ruteng", SZB: "Kuala Lumpur (Subang)", BWN: "Bandar Seri Begawan", MNL: "Manila", CRK: "Clark", CEB: "Cebu", ILO: "Iloilo", MPH: "Boracay (Caticlan)", KLO: "Kalibo (Boracay)", USU: "Coron (Busuanga)", CBO: "Cotabato", CGM: "Camiguin", TWT: "Tawi-Tawi", TBH: "Tablas", TAG: "Panglao (Bohol)", IAO: "Siargao", PNK: "Pontianak", HAQ: "Hanimaadhoo", KDM: "Kaadedhdhoo", NMF: "Maafaru (Noonu)", HRF: "Hoarafushi", GAN: "Gan (Addu)",
  // Oceania
  GUM: "Guam", SPN: "Saipan", MAJ: "Majuro", TKK: "Chuuk", ROR: "Palau (Koror)", KSA: "Kosrae", INU: "Nauru", RAR: "Rarotonga", TBU: "Tongatapu (Nuku'alofa)", PPT: "Tahiti (Papeete)", BOB: "Bora Bora", RFP: "Raiatea", HOI: "Hao", TIH: "Tikehau", KKR: "Kaukura", IUE: "Niue", WLS: "Wallis Island", TRW: "Tarawa", SON: "Espiritu Santo (Luganville)", TAH: "Tanna", IPC: "Easter Island", GKA: "Goroka", RAB: "Rabaul (Kokopo)", MCY: "Sunshine Coast", OOL: "Gold Coast", AVV: "Melbourne (Avalon)", NTL: "Newcastle", HBA: "Hobart", LST: "Launceston", AYQ: "Uluru (Ayers Rock)", GET: "Geraldton", ABX: "Albury", GOV: "Gove (Nhulunbuy)", KGI: "Kalgoorlie", LEA: "Exmouth (Learmonth)", WGA: "Wagga Wagga", XCH: "Christmas Island", CCK: "Cocos (Keeling) Islands", MJK: "Shark Bay", NLK: "Norfolk Island", HTI: "Hamilton Island", PPP: "Whitsunday Coast (Proserpine)", CHT: "Chatham Islands", KAT: "Kaitaia",
  // North America
  EWR: "New York (Newark)", LGA: "New York", SWF: "New York (Stewart)", HPN: "White Plains", ISP: "Long Island (Islip)", IAD: "Washington", DCA: "Washington", BWI: "Baltimore / Washington", MDW: "Chicago", ORD: "Chicago", RFD: "Chicago (Rockford)", DFW: "Dallas", DAL: "Dallas", PVD: "Providence", RDU: "Raleigh / Durham", CVG: "Cincinnati", PIE: "St. Petersburg / Clearwater", SNA: "Santa Ana (Orange County)", BUR: "Burbank (Los Angeles)", LGB: "Long Beach (Los Angeles)", ONT: "Ontario (Los Angeles)", TYS: "Knoxville", GSP: "Greenville / Spartanburg", XNA: "Fayetteville / Bentonville", BPT: "Beaumont / Port Arthur", GTR: "Columbus / Starkville", KOA: "Kona (Hawaii)", LIH: "Kauai (Lihue)", HNL: "Honolulu", OGG: "Maui (Kahului)", ITO: "Hilo (Hawaii)", JHM: "Kapalua (Maui)", MKK: "Molokai", LNY: "Lanai", ECP: "Panama City Beach", VPS: "Destin / Fort Walton Beach", TRI: "Tri-Cities (Tennessee)", PSC: "Tri-Cities (Pasco)", CMI: "Champaign", CWA: "Wausau", MBS: "Saginaw", PAE: "Seattle (Everett)", SUN: "Sun Valley (Hailey)", HDN: "Steamboat Springs (Hayden)", CNY: "Moab", MQT: "Marquette", OTH: "North Bend / Coos Bay", CMX: "Houghton", CIU: "Sault Ste. Marie (Michigan)", TTN: "Trenton", GRK: "Killeen", PIB: "Hattiesburg / Laurel", SHD: "Shenandoah Valley", OAJ: "Jacksonville (North Carolina)", LWB: "Lewisburg", BKW: "Beckley", CKB: "Clarksburg", BLV: "St. Louis (Belleville)", ESD: "Orcas Island", DUT: "Dutch Harbor (Unalaska)", BRW: "Utqiagvik (Barrow)", YYZ: "Toronto", YTZ: "Toronto", YHM: "Hamilton (Toronto)", YUL: "Montréal", YHU: "Montréal (Saint-Hubert)", YVR: "Vancouver", YXX: "Abbotsford (Vancouver)", YEG: "Edmonton", YHZ: "Halifax", YOW: "Ottawa", YKF: "Kitchener / Waterloo", YWG: "Winnipeg", YQM: "Moncton", YQA: "Muskoka", ZBF: "Bathurst", YUX: "Sanirajak (Hall Beach)", YLW: "Kelowna", YYJ: "Victoria", YQB: "Québec City",
  // Latin America and the Caribbean
  SAL: "San Salvador", SJO: "San José", LIR: "Liberia (Guanacaste)", NOB: "Nosara", BJX: "León / Guanajuato", SJD: "Los Cabos (San José del Cabo)", NLU: "Mexico City", MTT: "Minatitlán", TAM: "Tampico", VRA: "Varadero", FRS: "Flores (Tikal)", PAC: "Panama City", PTY: "Panama City", RTB: "Roatán", PMV: "Margarita Island (Porlamar)", LSP: "Paraguaná (Las Piedras)", PZO: "Ciudad Guayana", CCS: "Caracas", ANU: "Antigua", BGI: "Barbados (Bridgetown)", FDF: "Martinique (Fort-de-France)", PTP: "Guadeloupe (Pointe-à-Pitre)", GND: "Grenada", STT: "St. Thomas", STX: "St. Croix", SKB: "St. Kitts", NEV: "Nevis", UVF: "St. Lucia (Vieux Fort)", SLU: "St. Lucia (Castries)", AUA: "Aruba", BON: "Bonaire", CUR: "Curaçao", SXM: "Sint Maarten", MNI: "Montserrat", TAB: "Tobago", POS: "Port of Spain", EIS: "Tortola (Beef Island)", VIJ: "Virgin Gorda", SVD: "St. Vincent (Kingstown)", BDA: "Bermuda", GCM: "Grand Cayman", CYB: "Cayman Brac", DOM: "Dominica", AXA: "Anguilla", SBH: "St. Barthélemy", EUX: "St. Eustatius", SAB: "Saba", GDT: "Grand Turk", PLS: "Providenciales (Turks & Caicos)", GGT: "Exuma", TZN: "Congo Town (Andros)", TBI: "New Bight (Cat Island)", IGA: "Inagua", MYG: "Mayaguana", GBJ: "Marie-Galante", OCJ: "Ocho Rios (Boscobel)", BQU: "Bequia", MQS: "Mustique", JEE: "Jérémie",
  CNF: "Belo Horizonte", GRU: "São Paulo", CGH: "São Paulo", VCP: "Campinas (São Paulo)", GIG: "Rio de Janeiro", SDU: "Rio de Janeiro", JJD: "Jericoacoara", CKS: "Carajás (Parauapebas)", TMT: "Trombetas", IGR: "Iguazú (Puerto Iguazú)", IGU: "Foz do Iguaçu", BRC: "Bariloche", REL: "Trelew", CPC: "San Martín de los Andes", EZE: "Buenos Aires", AEP: "Buenos Aires", MVD: "Montevideo", RVY: "Rivera", UYU: "Uyuni", LPB: "La Paz", VVI: "Santa Cruz", GPS: "Galápagos (Baltra)", SCY: "Galápagos (San Cristóbal)", ESM: "Esmeraldas", LOH: "Loja", SNC: "Salinas", MDE: "Medellín", EOH: "Medellín", PSO: "Pasto", APO: "Apartadó", EJA: "Barrancabermeja", CAY: "Cayenne", OGL: "Georgetown", GEO: "Georgetown", PBM: "Paramaribo", ADZ: "San Andrés Island",
};

// Other names people type, on top of the city, airport name, code and country.
const ALSO_KNOWN = {
  CCJ: "calicut", MYQ: "mysore", IXD: "allahabad", TCR: "tuticorin", VTZ: "vizag", VGA: "amaravati", TRZ: "trichy", PNY: "pondicherry", DHM: "mcleodganj", KUU: "bhuntar", RJA: "rajamahendravaram", CNN: "cannanore", IXE: "mangalore", IXG: "belgaum", HBX: "hubli", BDQ: "baroda", DED: "mussoorie rishikesh", NMI: "bombay", DXN: "greater noida jewar", HDO: "delhi ncr", GBI: "gulbarga", RQY: "shimoga", SAG: "sai baba", HSR: "hirasar", IXW: "tatanagar", AYJ: "ram mandir", TIR: "tirumala", GAY: "bodh gaya bodhgaya", PGH: "nainital", IXU: "ellora ajanta", ISK: "nasik", IXY: "gandhidham", SHJ: "uae",
  SGN: "saigon", RGN: "rangoon", PEK: "peking", PKX: "peking", CAN: "canton", CGP: "chittagong", USM: "ko samui", YIA: "jogja", JOG: "jogja", NQZ: "nursultan nur-sultan", IST: "constantinople", MED: "madinah", JED: "makkah mecca umrah hajj", TLV: "jerusalem", RMO: "kishinev kiv", DJT: "pbi", TBS: "tiflis", CGN: "koln bonn", MUC: "munchen", VIE: "wien", PRG: "praha", WAW: "warszawa", LIS: "lisboa", CPH: "kobenhavn", GVA: "geneve", ZRH: "zuerich", ATH: "athina", FCO: "roma", FLR: "firenze", NAP: "napoli", VCE: "venezia", MXP: "milano", LIN: "milano", BGY: "milano orio al serio", TRN: "torino", GOA: "genova", ADB: "smyrna", OTP: "bucuresti", BEG: "beograd", SVQ: "sevilla", BNE: "gold coast", LAX: "hollywood", EWR: "new york city nyc new jersey", LGA: "new york city nyc", MCO: "disney", IAD: "dc", DCA: "dc", LHW: "zhongchuan", KEF: "iceland", UKK: "ust-kamenogorsk", PLZ: "port elizabeth", JRO: "safari", PPT: "polynesia", NAN: "fiji",
};

const COUNTRY = { AE: "UAE", US: "USA", HK: "Hong Kong", MO: "Macau" }; // as the rest of the site writes them
const named = new Intl.DisplayNames(["en"], { type: "region" });
const countryName = (cc) => COUNTRY[cc] ?? named.of(cc);

const core = readFileSync(new URL("../src/lib/providers/mock/data.ts", import.meta.url), "utf8");
const byHand = new Set([...core.matchAll(/^ {2}\{ code: "([A-Z]{3})", city: "[^"]*", name: "[^"]*", country:/gm)].map((m) => m[1]));
if (byHand.size < 40) throw new Error("Could not read the hand-written airports in data.ts");

// The airport to offer first where a city has several.
const MAIN = new Set("FCO GRU HND ICN PVG PEK IST MXP ORD IAD EZE GIG YYZ YUL YVR DFW IAH MIA LAX SEA BOS ATL MCO ARN KIX NGO TPE CGK MNL BRU BER OSL MEX PTY SVO TFS MEL BNE JNB CAI NBO LOS ACC ADD IKA MUC BCN MAD AMS ZRH GVA VIE LIS CPH HEL DUB MAN EDI GLA BHX ATH PRG WAW BUD OTP SGN HAN DAC RUH JED MCT KWI AKL HKG MDE SCL LIM BOG LPB VVI KRK CTU CKG XIY CAN SZX".split(" "));
const RANK = { large_airport: 1, medium_airport: 2 };
const clean = (s) => s.replace(/[|\\`]|\$\{/g, " ").replace(/\s+/g, " ").trim();
const airportName = (s) => clean(s.split(" / ")[0].split(",")[0]).replace(/\s*\bAirport\b\.?$/i, "").replace(/\s*\bAirport\b/i, "").trim();
const townName = (s) => clean(s.replace(/\s*\(.*?\)/g, "").split(",")[0]).replace(/\s*\/\s*/g, " / ");

const list = parseCsv(readFileSync(csvPath, "utf8"))
  .filter((r) => /^[A-Z]{3}$/.test(r.iata_code) && r.type !== "closed" && (r.scheduled_service === "yes" || ALSO.has(r.iata_code)) && !byHand.has(r.iata_code))
  .map((r) => {
    const code = r.iata_code;
    const lat = Number(r.latitude_deg);
    const lng = Number(r.longitude_deg);
    const name = airportName(r.name);
    return { code, cc: r.iso_country, lat: +lat.toFixed(3), lng: +lng.toFixed(3), tz: tzOf(lat, lng), rank: MAIN.has(code) ? 0 : (RANK[r.type] ?? 3), city: CITY[code] ?? (townName(r.municipality) || name), name, aka: ALSO_KNOWN[code] ?? "" };
  })
  .sort((a, b) => (a.code < b.code ? -1 : 1));

const known = new Set(list.map((a) => a.code));
const seen = new Set();
for (const a of list) {
  if (seen.has(a.code)) throw new Error(`Two airports share ${a.code}`);
  seen.add(a.code);
}
for (const [what, codes] of [["CITY", Object.keys(CITY)], ["ALSO_KNOWN", Object.keys(ALSO_KNOWN)], ["ALSO", [...ALSO]], ["MAIN", [...MAIN]]]) {
  const unused = codes.filter((c) => !known.has(c));
  if (unused.length) console.log(`${what} has codes that are not in the list: ${unused.join(" ")}`);
}

const zones = [...new Set(list.map((a) => a.tz))].sort();
const countries = Object.fromEntries([...new Set(list.map((a) => a.cc))].sort().map((cc) => [cc, countryName(cc)]));
const line = (a) => [a.code, a.cc, a.lat, a.lng, zones.indexOf(a.tz), a.rank, a.city, a.name, a.aka].join("|").replace(/\|$/, "");
const HEAD = "// Generated by scripts/build-airports.mjs from OurAirports (public domain). Don't edit by hand: change the script.\n";
const out = (file, text) => writeFileSync(new URL(`../src/lib/airports/${file}`, import.meta.url), HEAD + text);

out("india-data.ts", `// Indian airports beyond the hand-written ones. Small enough for every page.\n// code|latitude|longitude|size (1 large to 3 small)|city|airport|other names\nexport const INDIA_ROWS = \`${list.filter((a) => a.cc === "IN").map((a) => [a.code, a.lat, a.lng, a.rank, a.city, a.name, a.aka].join("|").replace(/\|$/, "")).join("\n")}\`;\n`);
const world = list.filter((a) => a.cc !== "IN");
out("world-data.ts", `// Every other airport with regular flights. Large: only import it through ./index (see the note there).\nexport const ZONES = ${JSON.stringify(zones)};\nexport const COUNTRIES: Record<string, string> = ${JSON.stringify(countries)};\n// code|country|latitude|longitude|time zone|size (0 main, 1 large to 3 small)|city|airport|other names\nexport const WORLD_ROWS = \`${world.map(line).join("\n")}\`;\n`);
console.log(`${byHand.size} by hand + ${list.length - world.length} more in India + ${world.length} abroad = ${byHand.size + list.length}`);
