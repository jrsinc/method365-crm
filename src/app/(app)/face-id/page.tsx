import { requireUser } from "@/lib/auth/dal";
import { all, get } from "@/lib/db";
import { HRM } from "@/lib/hrm-config";
import { isHr } from "@/lib/hrm";
import { TEAM_SQL } from "@/lib/records";
import { resetFace } from "@/lib/actions/hrm";
import { str, type SP } from "@/lib/page-helpers";
import { date } from "@/lib/format";
import { FaceEnrol } from "@/components/hrm/face-enrol";
import { Badge, Button, Card, Input, Notice, PageHeader } from "@/components/ui";

export const metadata = { title: "Face ID" };

/** Enrol your face once; managers and HR can reset their people's. The stored face data never leaves the server. */
export default async function FaceId({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const mine = get<{ samples: number; enrolled_at: string }>("SELECT samples, enrolled_at FROM hr_faces WHERE user_id = ?", user.id);
  const people = isHr(user.role)
    ? all<{ id: string; name: string; enrolled_at: string | null }>(`SELECT u.id, u.name, f.enrolled_at FROM users u LEFT JOIN hr_faces f ON f.user_id = u.id WHERE u.active = 1 AND u.is_system = 0 AND u.id <> ? ORDER BY u.name`, user.id)
    : all<{ id: string; name: string; enrolled_at: string | null }>(`SELECT u.id, u.name, f.enrolled_at FROM users u LEFT JOIN hr_faces f ON f.user_id = u.id WHERE u.id IN (${TEAM_SQL}) ORDER BY u.name`, user.id);
  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader title="Face ID" subtitle={HRM.faceRequired ? "A face check is needed at every check-in and check-out." : "Face checks are switched off (FACE_REQUIRED=0)."} crumbs={[{ href: "/hrm", label: "Home" }]} />
      {str(sp, "msg") && <Notice tone="blue">{str(sp, "msg")}</Notice>}
      <Card title="Your Face ID">
        {mine ? (
          <p className="text-sm"><Badge tone="green">Enrolled</Badge> <span className="ml-2 text-ink-2">on {date(mine.enrolled_at)} from {mine.samples} samples. To enrol again, ask your manager or HR to reset it.</span></p>
        ) : <FaceEnrol />}
      </Card>
      {people.length > 0 && (
        <Card title={isHr(user.role) ? "Everyone's Face ID" : "Your team's Face ID"} pad={false}>
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line text-left text-xs text-ink-2"><th className="px-4 py-2 font-medium">Name</th><th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2 font-medium">Reset</th></tr></thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-2 font-medium">{p.name}</td>
                  <td className="px-4 py-2">{p.enrolled_at ? <Badge tone="green">Enrolled {date(p.enrolled_at)}</Badge> : <Badge tone="amber">Not enrolled</Badge>}</td>
                  <td className="px-4 py-2">
                    {p.enrolled_at && (
                      <form action={resetFace.bind(null, p.id)} className="flex flex-wrap items-center gap-2">
                        <Input name="$confirm_password" type="password" placeholder="Your password" aria-label={`Your password to reset ${p.name}'s Face ID`} required className="h-8 w-40" autoComplete="current-password" />
                        <Button size="sm" type="submit">Reset</Button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <p className="text-xs text-ink-3">
        Face matching runs in your browser and the server compares it with your enrolled samples. It has no liveness check, so a printed photo
        could fool it; the snapshots kept with each check-in let managers spot this.
      </p>
    </div>
  );
}
