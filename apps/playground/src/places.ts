/**
 * Sales by place, written out as SQL: no sample table names a state or a country, and a map is only worth showing
 * over places a real map has. The numbers are made up and the same on every visit; the names are the ones the
 * playground's maps use (`maps.tsx`: `us-atlas` and `world-atlas`).
 */
const STATES = [
  "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware", "District of Columbia", "Florida", "Georgia", "Hawaii", "Idaho",
  "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan", "Minnesota", "Mississippi", "Missouri", "Montana",
  "Nebraska", "Nevada", "New Hampshire", "New Jersey", "New Mexico", "New York", "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania",
  "Rhode Island", "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming",
];

const COUNTRIES = [
  "United States of America", "Canada", "Mexico", "Brazil", "Argentina", "Chile", "Colombia", "Peru", "United Kingdom", "Ireland", "France", "Germany", "Spain",
  "Portugal", "Italy", "Netherlands", "Belgium", "Switzerland", "Austria", "Poland", "Sweden", "Norway", "Finland", "Denmark", "Greece", "Turkey", "Ukraine", "Egypt",
  "Morocco", "Nigeria", "Kenya", "Ethiopia", "South Africa", "Saudi Arabia", "United Arab Emirates", "India", "Pakistan", "Bangladesh", "China", "Japan",
  "South Korea", "Vietnam", "Thailand", "Malaysia", "Indonesia", "Philippines", "Australia", "New Zealand", "Kazakhstan",
];

/** A number that is always the same for a name. */
const steady = (name: string, scale: number) => {
  let seed = 7;
  for (const letter of name) seed = (seed * 31 + letter.charCodeAt(0)) % 9973;
  return Math.round((0.12 + (seed % 1000) / 1000) * scale);
};

const values = (names: string[], column: string, scale: number) =>
  `SELECT * FROM (VALUES\n${names.map((name) => `  ('${name.replaceAll("'", "''")}', ${steady(name, scale)})`).join(",\n")}\n) AS t(${column}, sales)`;

/** A row for every US state and the District of Columbia: `state`, `sales`. */
export const STATE_SALES = values(STATES, "state", 400_000);
/** A row for each of about fifty countries: `country`, `sales`. The rest of the world has no row, as real data has gaps. */
export const COUNTRY_SALES = values(COUNTRIES, "country", 2_400_000);
export const PLACE_NAMES = { states: STATES, countries: COUNTRIES };
