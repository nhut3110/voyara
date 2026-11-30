import { NextResponse, type NextRequest } from "next/server";
import {
  CATEGORIES,
  CATEGORY_CATALOG_VERSION,
} from "@/lib/catalogs";
import { createRequestId } from "@/server/http/api-response";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const etag = `"categories-${CATEGORY_CATALOG_VERSION}"`;
  if (request.headers.get("if-none-match") === etag) {
    return new NextResponse(null, { status: 304, headers: { ETag: etag } });
  }
  return NextResponse.json(
    {
      data: {
        version: CATEGORY_CATALOG_VERSION,
        categories: CATEGORIES,
      },
      request_id: createRequestId(),
    },
    {
      status: 200,
      headers: {
        ETag: etag,
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    }
  );
}
