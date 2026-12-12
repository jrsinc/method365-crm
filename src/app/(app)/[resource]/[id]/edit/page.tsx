import { notFound, redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth/dal";
import { getResource } from "@/lib/resources";
import { canAssign, canEdit, getRecord } from "@/lib/records";
import { saveRecord } from "@/lib/actions/records";
import { formOptions } from "@/lib/page-helpers";
import { RecordForm } from "@/components/record-form";
import { ProductLookup } from "@/components/product-lookup";
import { LocationPicker } from "@/components/hrm/location-picker";
import { WfhHome } from "@/components/hrm/wfh-home";
import { HRM } from "@/lib/hrm-config";
import { leaveFormFields, leaveFormOptions } from "@/lib/leave-form";
import { WFH } from "@/lib/config";
import { Card, PageHeader } from "@/components/ui";

export default async function EditPage({ params }: { params: Promise<{ resource: string; id: string }> }) {
  const { resource, id } = await params;
  const def = getResource(resource);
  if (!def) notFound();
  const user = await requireUser();
  const row = getRecord(def, user, id);
  if (!row) notFound();
  if (!canEdit(def, user, row)) redirect("/forbidden");
  // Work from home requests keep their own form (no leave type to pick; home address and pin instead).
  const leave = def.key === "leave-requests";
  const wfh = leave && row.leave_type === WFH;
  return (
    <div className="max-w-5xl">
      <PageHeader
        title={`Edit ${String(row.__title)}`}
        crumbs={[{ href: `/${def.key}`, label: def.label }, { href: `/${def.key}/${id}`, label: String(row.__title) }]}
      />
      <Card>
        <RecordForm
          fields={leave ? leaveFormFields(def.fields, wfh) : def.fields}
          hidden={wfh ? { leave_type: WFH } : undefined}
          values={row}
          action={saveRecord.bind(null, def.key, id)}
          options={leave && !wfh ? leaveFormOptions(formOptions(def, user)) : formOptions(def, user)}
          cancelHref={`/${def.key}/${id}`}
          canAssign={canAssign(def, user)}
          confirmPassword
          before={def.key === "catalogue" ? <ProductLookup /> : def.key === "work-locations" ? <LocationPicker /> : wfh ? <WfhHome radius={HRM.homeRadiusM} /> : undefined}
          confirmHint={def.key === "accounts"
            ? "Account changes are checked and your sales managers are notified."
            : "Every change is checked against your password and recorded in the audit log."}
        />
      </Card>
    </div>
  );
}
