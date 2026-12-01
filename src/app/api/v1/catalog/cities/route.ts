import { NextRequest, NextResponse } from "next/server";
import cities from "@/server/catalog/cities.json";
import { CITIES, normalizeSearch } from "@/lib/travel-options";

export const runtime = "nodejs";
const index = cities.map(([id, country, name, aliases]) => ({
  id: String(id), country: String(country), name: String(name),
  search: normalizeSearch(`${name},${aliases}`),
}));
export function GET(request: NextRequest) {
  const country = (request.nextUrl.searchParams.get("country") || "").toUpperCase();
  const query = normalizeSearch((request.nextUrl.searchParams.get("q") || "").slice(0, 120));
  if (!/^[A-Z]{2}$/.test(country)) return NextResponse.json({ cities: [] }, { status: 400 });
  const countryCities = index.filter(city => city.country === country);
  const curated = (CITIES[country] || []).map(name => {
    const match = countryCities.find(city => city.search.split(",").includes(normalizeSearch(name)));
    return { id: match?.id || `local-${name}`, name, search: `${normalizeSearch(name)},${match?.search || ""}` };
  });
  const curatedIds = new Set(curated.map(city => city.id));
  const matches = [...curated, ...countryCities.filter(city => !curatedIds.has(city.id))]
    .filter(city => !query || city.search.includes(query));
  const unique = new Map<string, { id: string; name: string }>();
  for (const city of matches) {
    const key = normalizeSearch(city.name);
    if (!unique.has(key)) unique.set(key, { id: city.id, name: city.name });
    if (unique.size >= 20) break;
  }
  return NextResponse.json({ cities: [...unique.values()] }, { headers: { "Cache-Control": "public, max-age=86400" } });
}
