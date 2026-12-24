import { requireUser } from "@/lib/auth/dal";
import { btnClass, PageHeader } from "@/components/ui";

export const metadata = { title: "Medicines training" };

/** Medicines foundation module: open to every signed-in user, whatever their access role (see api/medicines). */
export default async function MedicinesPage() {
  await requireUser();
  return (
    <div className="space-y-4">
      <PageHeader title="Medicines training" subtitle="How medicines work, drug classes, therapeutic areas and a searchable drug directory. For training and reference only."
        actions={<a href={"/api/medicines?full=1"} className={btnClass()}>Open full screen</a>} />
      <iframe src="/api/medicines" title="Medicines foundation module"
        className="h-[calc(100vh-12rem)] min-h-[480px] w-full rounded-lg border border-line bg-white" />
    </div>
  );
}
