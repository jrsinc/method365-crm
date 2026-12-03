import { redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth/dal";
import { moduleLevel } from "@/lib/roles";
import { all } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { HtsCheckTable, type HtsCheckRow } from "@/components/hts-check-table";

export const metadata = { title: "HTS code check" };

export default async function HtsCheck() {
  const user = await requireUser();
  if (moduleLevel(user.role, "catalogue") === "none") redirect("/forbidden");
  const rows = all<HtsCheckRow>(
    `SELECT id, number, name, material_id_type, material_id, hts_code, status FROM products
      WHERE deactivated_at IS NULL ORDER BY name, number LIMIT 2000`);
  return (
    <div className="space-y-4">
      <PageHeader
        title="HTS code check"
        subtitle="Every product's HTS code checked against the US Harmonized Tariff Schedule on hts.usitc.gov, and against the product's active substance."
        crumbs={[{ href: "/catalogue", label: "Product Master" }]}
      />
      <HtsCheckTable rows={rows} editable={can(user, "products.manage")} />
    </div>
  );
}
