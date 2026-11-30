import { redirect } from "next/navigation";

export default async function SpaceIndexRedirect({
  params,
}: {
  params: Promise<{ spaceId: string }>;
}) {
  const { spaceId } = await params;
  redirect(`/s/${encodeURIComponent(spaceId)}/overview`);
}
