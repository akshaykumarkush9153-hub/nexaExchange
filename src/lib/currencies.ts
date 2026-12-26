export interface CurrencyInfo {
  code: string;
  name: string;
  country: string;
  countryCode: string;
  symbol: string;
}

function flagFromCountry(code: string): string {
  return code
    .toUpperCase()
    .split("")
    .map((char) => String.fromCodePoint(127397 + char.charCodeAt(0)))
    .join("");
}

const RAW_CURRENCIES: Array<[string, string, string, string, string]> = [
  ["NPR", "Nepalese Rupee", "Nepal", "NP", "रू"],
  ["INR", "Indian Rupee", "India", "IN", "₹"],
  ["USD", "US Dollar", "United States", "US", "$"],
  ["EUR", "Euro", "Eurozone", "EU", "€"],
  ["GBP", "British Pound", "United Kingdom", "GB", "£"],
  ["AED", "UAE Dirham", "United Arab Emirates", "AE", "د.إ"],
  ["SAR", "Saudi Riyal", "Saudi Arabia", "SA", "﷼"],
  ["QAR", "Qatari Riyal", "Qatar", "QA", "ر.ق"],
  ["AUD", "Australian Dollar", "Australia", "AU", "A$"],
  ["CAD", "Canadian Dollar", "Canada", "CA", "C$"],
  ["SGD", "Singapore Dollar", "Singapore", "SG", "S$"],
  ["MYR", "Malaysian Ringgit", "Malaysia", "MY", "RM"],
  ["THB", "Thai Baht", "Thailand", "TH", "฿"],
  ["JPY", "Japanese Yen", "Japan", "JP", "¥"],
  ["CNY", "Chinese Yuan", "China", "CN", "¥"],
  ["KRW", "South Korean Won", "South Korea", "KR", "₩"],
  ["BDT", "Bangladeshi Taka", "Bangladesh", "BD", "৳"],
  ["PKR", "Pakistani Rupee", "Pakistan", "PK", "₨"],
  ["LKR", "Sri Lankan Rupee", "Sri Lanka", "LK", "Rs"],
  ["CHF", "Swiss Franc", "Switzerland", "CH", "CHF"],
  ["NZD", "New Zealand Dollar", "New Zealand", "NZ", "NZ$"],
  ["HKD", "Hong Kong Dollar", "Hong Kong", "HK", "HK$"],
  ["KWD", "Kuwaiti Dinar", "Kuwait", "KW", "د.ك"],
  ["OMR", "Omani Rial", "Oman", "OM", "ر.ع."],
  ["BHD", "Bahraini Dinar", "Bahrain", "BH", "د.ب"],
  ["TRY", "Turkish Lira", "Turkey", "TR", "₺"],
  ["IDR", "Indonesian Rupiah", "Indonesia", "ID", "Rp"],
  ["VND", "Vietnamese Dong", "Vietnam", "VN", "₫"],
  ["PHP", "Philippine Peso", "Philippines", "PH", "₱"],
  ["MXN", "Mexican Peso", "Mexico", "MX", "MX$"],
  ["BRL", "Brazilian Real", "Brazil", "BR", "R$"],
  ["ZAR", "South African Rand", "South Africa", "ZA", "R"],
  ["RUB", "Russian Ruble", "Russia", "RU", "₽"],
  ["SEK", "Swedish Krona", "Sweden", "SE", "kr"],
  ["NOK", "Norwegian Krone", "Norway", "NO", "kr"],
  ["DKK", "Danish Krone", "Denmark", "DK", "kr"],
  ["PLN", "Polish Zloty", "Poland", "PL", "zł"],
  ["CZK", "Czech Koruna", "Czechia", "CZ", "Kč"],
  ["HUF", "Hungarian Forint", "Hungary", "HU", "Ft"],
  ["ILS", "Israeli New Shekel", "Israel", "IL", "₪"],
  ["EGP", "Egyptian Pound", "Egypt", "EG", "E£"],
  ["NGN", "Nigerian Naira", "Nigeria", "NG", "₦"],
  ["KES", "Kenyan Shilling", "Kenya", "KE", "KSh"],
  ["TZS", "Tanzanian Shilling", "Tanzania", "TZ", "TSh"],
  ["UGX", "Ugandan Shilling", "Uganda", "UG", "USh"],
  ["ZMW", "Zambian Kwacha", "Zambia", "ZM", "ZK"],
  ["MUR", "Mauritian Rupee", "Mauritius", "MU", "₨"],
  ["MAD", "Moroccan Dirham", "Morocco", "MA", "د.م."],
  ["JOD", "Jordanian Dinar", "Jordan", "JO", "د.ا"],
  ["LBP", "Lebanese Pound", "Lebanon", "LB", "ل.ل"],
  ["AFN", "Afghan Afghani", "Afghanistan", "AF", "؋"],
  ["MMK", "Myanmar Kyat", "Myanmar", "MM", "K"],
  ["BTN", "Bhutanese Ngultrum", "Bhutan", "BT", "Nu."],
  ["MVR", "Maldivian Rufiyaa", "Maldives", "MV", "Rf"],
  ["IRR", "Iranian Rial", "Iran", "IR", "﷼"],
  ["IQD", "Iraqi Dinar", "Iraq", "IQ", "ع.د"],
  ["KHR", "Cambodian Riel", "Cambodia", "KH", "៛"],
  ["LAK", "Lao Kip", "Laos", "LA", "₭"],
  ["BND", "Brunei Dollar", "Brunei", "BN", "B$"],
  ["TWD", "New Taiwan Dollar", "Taiwan", "TW", "NT$"],
  ["FJD", "Fijian Dollar", "Fiji", "FJ", "FJ$"],
];

export const CURRENCY_CATALOG: CurrencyInfo[] = RAW_CURRENCIES.map(
  ([code, name, country, countryCode, symbol]) => ({
    code,
    name,
    country,
    countryCode,
    symbol,
  })
);

const BY_CODE = new Map(CURRENCY_CATALOG.map((item) => [item.code, item]));

export const HOME_CURRENCY = "NPR";
export const DEFAULT_QUOTE_CURRENCY = "INR";

export function getCurrencyInfo(code: string): CurrencyInfo | undefined {
  return BY_CODE.get(code.toUpperCase());
}

export function isSupportedCurrency(code: string): boolean {
  return BY_CODE.has(code.toUpperCase());
}

export function currencyFlag(code: string): string {
  const info = BY_CODE.get(code.toUpperCase());
  return info ? flagFromCountry(info.countryCode) : "🏳️";
}

export function currencySymbol(code: string): string {
  return BY_CODE.get(code.toUpperCase())?.symbol ?? code.toUpperCase();
}

export function currencyName(code: string): string {
  const info = BY_CODE.get(code.toUpperCase());
  return info ? `${info.name}` : code.toUpperCase();
}

export function flagForCountry(countryCode: string): string {
  return flagFromCountry(countryCode);
}
