// Tells consent.js whether this visitor is somewhere that must be asked before tracking cookies load:
// the European Economic Area, the United Kingdom, Switzerland, or California.
const ASK = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH".split(" "));
export function mustAsk(geo) {
  const c = geo && geo.country && geo.country.code, s = geo && geo.subdivision && geo.subdivision.code;
  return ASK.has(c) || (c === "US" && s === "CA");
}
export default async (req, context) => new Response(JSON.stringify({ ask: mustAsk(context.geo) }), { headers: { "content-type": "application/json", "cache-control": "private, max-age=3600" } });
export const config = { path: "/api/region", onError: "bypass" };
