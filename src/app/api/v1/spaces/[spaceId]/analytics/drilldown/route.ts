import type { NextRequest } from "next/server";
import { GET as listExpensesGet } from "@/app/api/v1/spaces/[spaceId]/expenses/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  return listExpensesGet(request, context);
}
