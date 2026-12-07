import { requireModule } from "@/lib/auth/dal";
import { EXPENSE_CATEGORIES } from "@/lib/config";
import { hrNow } from "@/lib/hrm";
import { listCurrencies, baseCurrency } from "@/lib/settings";
import { createExpense } from "@/lib/actions/hrm2";
import { str, type SP } from "@/lib/page-helpers";
import { FileInput } from "@/components/hrm/file-input";
import { Button, Card, Input, Label, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";

export const metadata = { title: "New expense claim" };

export default async function NewExpense({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  await requireModule("expenses");
  const { day } = hrNow();
  const currencies = listCurrencies(true);
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="New expense claim" subtitle="Sent to your manager for approval." crumbs={[{ href: "/hrm", label: "Home" }, { href: "/expenses", label: "Expenses" }]} />
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      <Card>
        <form action={createExpense} className="grid gap-4 sm:grid-cols-2">
          <div><Label htmlFor="date" required>Date</Label><Input id="date" name="date" type="date" max={day} defaultValue={day} required /></div>
          <div><Label htmlFor="category" required>Category</Label><Select id="category" name="category" required defaultValue=""><option value="" disabled>Choose…</option>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></div>
          <div><Label htmlFor="amount" required>Amount</Label><Input id="amount" name="amount" type="number" step="0.01" min="0.01" inputMode="decimal" required /></div>
          <div><Label htmlFor="currency" required>Currency</Label><Select id="currency" name="currency" defaultValue={baseCurrency().code} required>{currencies.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</Select></div>
          <div className="sm:col-span-2"><Label htmlFor="merchant">Merchant</Label><Input id="merchant" name="merchant" placeholder="Shop, airline, restaurant…" maxLength={150} /></div>
          <div className="sm:col-span-2"><Label htmlFor="description" required>Description</Label><Textarea id="description" name="description" rows={3} required minLength={3} placeholder="What it was for" /></div>
          <fieldset className="space-y-3 rounded-md border border-line p-3 sm:col-span-2">
            <legend className="px-1 text-sm font-medium">Receipt</legend>
            <label className="flex items-start gap-2 text-sm"><input type="radio" name="receipt_mode" value="file" defaultChecked className="mt-1" />
              <span className="flex-1">Attach the receipt: a photo (your phone camera works) or a PDF
                <span className="mt-2 block"><FileInput name="receipt" /></span></span></label>
            <label className="flex items-start gap-2 text-sm"><input type="radio" name="receipt_mode" value="none" className="mt-1" />
              <span className="flex-1">No receipt (your manager is told)
                <Input name="no_receipt_reason" className="mt-2" placeholder="Why there's no receipt" maxLength={500} /></span></label>
          </fieldset>
          <div className="flex gap-2 sm:col-span-2"><Button variant="primary" type="submit">Submit claim</Button><LinkButton href="/expenses">Cancel</LinkButton></div>
        </form>
      </Card>
    </div>
  );
}
