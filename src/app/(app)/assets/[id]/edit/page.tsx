import { notFound } from "next/navigation";
import { requireModule } from "@/lib/auth/dal";
import { get } from "@/lib/db";
import { hrNow } from "@/lib/hrm";
import { activeLocations, assetManager, canSeeAsset } from "@/lib/hrm-assets";
import { saveAsset } from "@/lib/actions/hrm3";
import { baseCurrency, listCurrencies } from "@/lib/settings";
import { str, type SP } from "@/lib/page-helpers";
import { AssetForm } from "@/components/hrm/asset-form";
import { Card, Notice, PageHeader } from "@/components/ui";

export const metadata = { title: "Edit asset" };

export default async function EditAsset({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireModule("assets");
  const a = get<{ tag: string; name: string; category: string; model_number: string; serial_number: string | null; purchase_date: string | null; cost: number | null;
    currency: string | null; condition: string; scope: string; location_id: string | null; status: string; notes: string | null; holder_id: string | null }>("SELECT * FROM hr_assets WHERE id = ?", id);
  if (!a || !assetManager(user) || !canSeeAsset(user, a)) notFound();
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title={`Edit ${a.tag}`} crumbs={[{ href: "/hrm", label: "Home" }, { href: "/assets?view=inventory", label: "Assets" }, { href: `/assets/${id}`, label: a.tag }]} />
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      <Card><AssetForm action={saveAsset.bind(null, id)} v={a} locations={activeLocations()} currencies={listCurrencies(true)} baseCurrency={baseCurrency().code} today={hrNow().day} cancel={`/assets/${id}`} /></Card>
    </div>
  );
}
