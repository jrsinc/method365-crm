import { redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth/dal";
import { RESOURCES } from "@/lib/resources";
import { canCreate } from "@/lib/records";
import { saveRecord } from "@/lib/actions/records";
import { formOptions, str, type SP } from "@/lib/page-helpers";
import { peekNumber } from "@/lib/settings";
import { RecordForm } from "@/components/record-form";
import { ProductLookup } from "@/components/product-lookup";

export const metadata = { title: "New product" };

/** The New product form, inside the "+ Add product" pop-up. Saving goes to /popup/product-saved, which hands the product back. */
export default async function PopupNewProduct({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const def = RESOURCES.catalogue;
  const user = await requireUser();
  if (!canCreate(def, user)) redirect("/popup/product-saved?denied=1");
  const values: Record<string, unknown> = {};
  if (str(sp, "name")) values.name = str(sp, "name").slice(0, 200);
  if (def.numberEntity && def.numberField) values[def.numberField] = peekNumber(def.numberEntity);
  return (
    <RecordForm
      fields={def.fields}
      values={values}
      hidden={{ returnTo: "/popup/product-saved?id={id}" }}
      action={saveRecord.bind(null, def.key, null)}
      options={formOptions(def, user)}
      cancelHref="/popup/product-saved?cancel=1"
      submitLabel="Create product"
      canAssign={can(user, "records.assign")}
      before={<ProductLookup />}
    />
  );
}
