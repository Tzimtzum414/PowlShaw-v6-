import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE_COPY } from "@/config/site-copy";
import { WorkStudioEditor } from "@/components/studio/WorkStudioEditor";
import { loadStudioInitialData, requireDeskActor } from "../../_data";

export const instant = false;

export const metadata: Metadata = {
  title: SITE_COPY.desk.title,
  robots: { index: false, follow: false },
};

export default async function EditWorkEditorPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const actor = await requireDeskActor(`/desk/editor/${encodeURIComponent(id)}`);
  const initialData = await loadStudioInitialData(actor, id);
  if (!initialData || !initialData.existingWork) {
    notFound();
  }
  return <WorkStudioEditor initialData={initialData} />;
}
