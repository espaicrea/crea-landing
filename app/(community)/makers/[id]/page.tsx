import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { viewer } from "@/lib/community/auth";
import { makerPath } from "@/lib/community/handles";
import { makerById } from "@/lib/community/queries";

export default async function LegacyMakerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const user = await makerById(id, await viewer());
  if (!user) notFound();
  // GitHub handles can change, so resolve the UUID on each visit.
  redirect(makerPath(user.username));
}
