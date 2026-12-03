// Builds src/lib/geo-data.json: only what the CRM uses from country-region-data (country name, short code and region
// names), about a quarter of the full file, so forms load faster. Run again after updating country-region-data:
//   node scripts/make-geo-data.cjs
const fs = require("fs");
const path = require("path");
const data = require("country-region-data/data.json");
const slim = data.map((c) => [c.countryName, c.countryShortCode, c.regions.map((r) => r.name)]);
fs.writeFileSync(path.join(__dirname, "..", "src", "lib", "geo-data.json"), JSON.stringify(slim));
console.log(`${slim.length} countries written to src/lib/geo-data.json`);
