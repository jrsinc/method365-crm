import { all, get } from "@/lib/db";
import { EMPLOYEE_STATUSES, EMPLOYMENT_TYPES } from "@/lib/config";
import { saveHrDetails } from "@/lib/actions/hr-details";
import { ActionForm } from "@/components/admin-forms";
import { Card, Input, Label, Select, Textarea } from "@/components/ui";

type Emp = {
  number: string | null; employment_type: string | null; status: string | null; joining_date: string | null; leaving_date: string | null;
  phone: string | null; date_of_birth: string | null; address: string | null; emergency_contact: string | null; emergency_phone: string | null;
  location_id: string | null; notes: string | null;
};

/** HR details on the user page: everything the old Employees module held. One person = one user. */
export function HrDetailsCard({ userId, name }: { userId: string; name: string }) {
  const e = get<Emp>("SELECT * FROM hr_employees WHERE user_id = ? AND deactivated_at IS NULL ORDER BY created_at LIMIT 1", userId) ?? ({} as Partial<Emp>);
  const locations = all<{ id: string; name: string; country: string | null }>("SELECT id, name, country FROM hr_locations WHERE deactivated_at IS NULL ORDER BY name");
  return (
    <Card title={<span>HR details{e.number ? <span className="ml-2 text-xs font-normal text-ink-3">Employee # {e.number}</span> : null}</span>}>
      <ActionForm action={saveHrDetails.bind(null, userId)} submitLabel="Save HR details" reason={`Enter your password to save ${name}'s HR details.`}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="h_type">Employment type</Label>
            <Select id="h_type" name="employment_type" defaultValue={e.employment_type ?? "Full-time"}>{EMPLOYMENT_TYPES.map((t) => <option key={t}>{t}</option>)}</Select></div>
          <div><Label htmlFor="h_status">Employment status</Label>
            <Select id="h_status" name="status" defaultValue={e.status ?? "Active"}>{EMPLOYEE_STATUSES.map((t) => <option key={t}>{t}</option>)}</Select></div>
          <div><Label htmlFor="h_join">Joining date</Label><Input id="h_join" name="joining_date" type="date" defaultValue={e.joining_date ?? ""} />
            <p className="mt-1 text-xs text-ink-3">Paid leave builds up from this date in the joining year.</p></div>
          <div><Label htmlFor="h_leave">Leaving date</Label><Input id="h_leave" name="leaving_date" type="date" defaultValue={e.leaving_date ?? ""} /></div>
          <div><Label htmlFor="h_phone">Phone</Label><Input id="h_phone" name="phone" type="tel" defaultValue={e.phone ?? ""} /></div>
          <div><Label htmlFor="h_dob">Date of birth</Label><Input id="h_dob" name="date_of_birth" type="date" defaultValue={e.date_of_birth ?? ""} /></div>
          <div><Label htmlFor="h_ec">Emergency contact</Label><Input id="h_ec" name="emergency_contact" defaultValue={e.emergency_contact ?? ""} /></div>
          <div><Label htmlFor="h_ep">Emergency phone</Label><Input id="h_ep" name="emergency_phone" type="tel" defaultValue={e.emergency_phone ?? ""} /></div>
          <div className="sm:col-span-2"><Label htmlFor="h_loc">Work location</Label>
            <Select id="h_loc" name="location_id" defaultValue={e.location_id ?? ""}>
              <option value="">Any work location</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}{l.country ? ` (${l.country})` : ""}</option>)}
            </Select>
            <p className="mt-1 text-xs text-ink-3">They check in here, and get this location&apos;s country&apos;s holidays (USA or India). With none, only holidays for all countries apply.</p></div>
          <div className="sm:col-span-2"><Label htmlFor="h_addr">Home address</Label><Textarea id="h_addr" name="address" rows={2} defaultValue={e.address ?? ""} /></div>
          <div className="sm:col-span-2"><Label htmlFor="h_notes">HR notes</Label><Textarea id="h_notes" name="notes" rows={2} defaultValue={e.notes ?? ""} /></div>
          <p className="text-xs text-ink-3 sm:col-span-2">Paid and sick leave are the same for everyone and come from the Leave policy.</p>
        </div>
      </ActionForm>
    </Card>
  );
}
