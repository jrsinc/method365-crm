import { redirect } from "next/navigation";
import { requireModule } from "@/lib/auth/dal";
import { hrNow } from "@/lib/hrm";
import { activeLocations, assetManager } from "@/lib/hrm-assets";
import { saveAsset } from "@/lib/actions/hrm3";
import { baseCurrency, listCurrencies } from "@/lib/settings";
import { str, type SP } from "@/lib/page-helpers";
import { AssetForm } from "@/components/hrm/asset-form";
import { Card, Notice, PageHeader } from "@/components/ui";

export const metadata = { title: "Add asset" };

export default async function NewAsset({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireModule("assets");
  if (!assetManager(user)) redirect("/assets?msg=" + encodeURIComponent("Only managers and HR keep the asset inventory."));
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="Add asset" crumbs={[{ href: "/hrm", label: "Home" }, { href: "/assets?view=inventory", label: "Assets" }]} />
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      <Card><AssetForm action={saveAsset.bind(null, null)} locations={activeLocations()} currencies={listCurrencies(true)} baseCurrency={baseCurrency().code} today={hrNow().day} cancel="/assets?view=inventory" /></Card>
    </div>
  );
}
