import fs from "node:fs";
import ct from "countries-and-timezones";
import { countries } from "countries-list";
const display = new Intl.DisplayNames(["vi"], { type: "region" });
const zones = ct.getAllTimezones();
const output = {
  sources: [
    "countries-list (MIT)",
    "countries-and-timezones (MIT)",
    "Intl.DisplayNames vi (CLDR)",
  ],
  countries: Object.entries(countries)
    .filter(([code]) => ct.getCountry(code))
    .map(([code, country]) => ({
      code,
      name: display.of(code) || country.name,
      english: country.name,
      currencies: country.currency,
      timezones: ct.getCountry(code).timezones,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi")),
  timezones: Object.values(zones).map((zone) => ({
    id: zone.name,
    countries: zone.countries,
    offset: zone.utcOffsetStr,
    aliasOf: zone.aliasOf,
  })),
};
fs.writeFileSync(
  "docs/contracts/travel-options.json",
  JSON.stringify(output, null, 2) + "\n",
);
console.log(
  `Generated ${output.countries.length} countries and ${output.timezones.length} IANA zones.`,
);
