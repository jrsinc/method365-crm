import Link from "@/components/link";
import { requireUser } from "@/lib/auth/dal";
import { APP_NAME, PROVIDED_BY } from "@/lib/config";
import { MODULES, moduleLevel, roleLabel } from "@/lib/roles";
import { cookies } from "next/headers";
import { PORTAL_COOKIE, readPortal } from "@/lib/portal";
import { Card, cx } from "@/components/ui";
import { Icon } from "@/components/icons";

export const metadata = { title: "User guide" };

/* ---------- flow charts ---------- */

type Node = { label: string; note?: string; kind?: "start" | "step" | "check" | "end" | "stop" };
/** A decision's other way out, drawn under the chart. */
type Branch = { from: string; to: string };

const NODE_STYLE: Record<NonNullable<Node["kind"]>, string> = {
  start: "border-accent bg-accent text-accent-ink",
  step: "border-line bg-surface",
  check: "border-[var(--warn)] bg-warn-soft text-warn rounded-[18px]",
  end: "border-[var(--good)] bg-[var(--good-soft)] text-good",
  stop: "border-[var(--danger)] bg-[var(--danger-soft)] text-danger",
};

/** A left-to-right flow chart that wraps on small screens. Decisions are amber; their "no" path is listed below. */
function Flow({ title, nodes, branches }: { title: string; nodes: Node[]; branches?: Branch[] }) {
  return (
    <figure className="mt-4 rounded-lg border border-line bg-surface-2/40 p-3" aria-label={title}>
      <figcaption className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-3">Flow chart: {title}</figcaption>
      <ol className="flex flex-wrap items-stretch gap-y-2">
        {nodes.map((n, i) => (
          <li key={i} className="flex items-center">
            <div className={cx("min-w-[92px] max-w-[170px] rounded-md border px-2.5 py-1.5 text-center text-xs shadow-sm", NODE_STYLE[n.kind ?? "step"])}>
              <span className="block font-semibold leading-tight">{n.kind === "check" ? `${n.label}?` : n.label}</span>
              {n.note && <span className="mt-0.5 block text-[10.5px] leading-tight opacity-80">{n.note}</span>}
            </div>
            {i < nodes.length - 1 && (
              <span className="mx-1 flex flex-col items-center text-ink-3" aria-hidden>
                {n.kind === "check" && <span className="text-[10px] font-semibold text-good">Yes</span>}
                <svg width="22" height="10" viewBox="0 0 22 10"><path d="M0 5h18M14 1l5 4-5 4" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
              </span>
            )}
          </li>
        ))}
      </ol>
      {branches && branches.length > 0 && (
        <ul className="mt-2 space-y-0.5 border-t border-line pt-2 text-xs text-ink-2">
          {branches.map((b, i) => (
            <li key={i}><span className="font-semibold text-danger">No</span> at &ldquo;{b.from}?&rdquo; → {b.to}</li>
          ))}
        </ul>
      )}
    </figure>
  );
}

/* ---------- guide content ---------- */

type Section = { id: string; icon: string; title: string; intro: string; steps: React.ReactNode[]; flow?: React.ReactNode; tip?: React.ReactNode };

const L = ({ href, children }: { href: string; children: React.ReactNode }) => <Link href={href} className="font-medium text-accent hover:underline">{children}</Link>;

const SECTIONS: Section[] = [
  {
    id: "start", icon: "home", title: "Signing in and getting around",
    intro: "Sign in with your work email, then your password, then (if asked) the 6-digit code we email you.",
    steps: [
      <>Type your work email and click <strong>Continue</strong>. If no user has that email, you&apos;re told straight away: check it, or ask your administrator to add you.</>,
      <>Enter your password. Five wrong passwords lock the account for a while; an administrator can unlock it sooner.</>,
      <>When two-factor sign-in is on, enter the code from the email. You can turn two-factor <strong>on</strong> in your profile, but only an administrator can turn it off.</>,
      <>Use the sidebar to move between modules (collapse it with the panel icon at the bottom). <kbd className="rounded border border-line px-1 text-xs">Ctrl K</kbd> searches, <strong>+</strong> in the top bar creates any record, and the bell shows your notifications.</>,
      <><strong>Every change asks for your password</strong>: edit forms, stage and status buttons, ticking a task done, moving a card, product and quote lines, and converting a lead. A wrong password changes nothing and is logged.</>,
      <>Every dropdown can be <strong>typed in</strong>: click it and start typing, and only the matching options are listed. When what you typed isn&apos;t there, pick <strong>+ Create &ldquo;…&rdquo;</strong> to add it (a company, contact, supplier, product, or a new option for everyone such as an industry).</>,
      <>On a record page, <strong>Minimise »</strong> at the top of the right-hand panel (tasks, activity, record info) folds it into a slim bar so the record uses the full width. <strong>« Show</strong> brings it back; your choice is remembered on that computer.</>,
      <>A thin bar at the very top of the window shows that the next page is loading.</>,
    ],
    flow: (
      <Flow title="Signing in"
        nodes={[{ label: "Enter work email", kind: "start" }, { label: "Email known", kind: "check" }, { label: "Enter password" }, { label: "Password right", kind: "check" },
          { label: "Two-factor on", kind: "check", note: "for you or everyone" }, { label: "Enter emailed code" }, { label: "Home", kind: "end" }]}
        branches={[{ from: "Email known", to: "“No user found with this email”: ask your administrator." },
          { from: "Password right", to: "Try again; 5 wrong tries lock the account." },
          { from: "Two-factor on", to: "Straight to Home." }]} />
    ),
  },
  {
    id: "visibility", icon: "shield", title: "Who sees which records",
    intro: "You see the work that's yours. Managers also see their team's.",
    steps: [
      <><strong>Everyone</strong> sees the leads, contacts, opportunities, quotes, sales and purchase orders, cases, tasks and activities that are <strong>assigned to them</strong> or that <strong>they created</strong>.</>,
      <><strong>Accounts</strong>: everyone sees the whole company list. Only the owner, the person who created it and their managers can edit an account.</>,
      <><strong>Managers</strong> also see everything assigned to anyone who reports to them in the <L href="/organogram">Organogram</L>, directly or further down.</>,
      <>Some roles can see every record; your administrator sets this.</>,
      <>Home, Analytics, Reports, Forecast and the Calendar follow the same rule, so your numbers only include the records you can see.</>,
      <>Product Master, price books, suppliers and approvals are shared by everyone who has access to that module.</>,
      <><strong>Support tickets</strong>: you see the tickets you raised.</>,
    ],
    flow: (
      <Flow title="Can I see this record?"
        nodes={[{ label: "Open a record", kind: "start" }, { label: "Yours or your team's", kind: "check", note: "assigned to or created by" }, { label: "See it", kind: "end" }]}
        branches={[{ from: "Yours or your team's", to: "It's hidden, unless your role can see every record." }]} />
    ),
  },
  {
    id: "team", icon: "users", title: "Organogram and edit reviews",
    intro: "Who reports to whom, and who checks your edits.",
    steps: [
      <><L href="/organogram">Organogram</L> shows the reporting tree: who you report to and who reports to you. If yours is wrong, ask your administrator.</>,
      <>Every edit is saved straight away and sent to the editor&apos;s manager (account edits also go to every sales manager). The editor simply sees the change saved; there&apos;s no &ldquo;pending&rdquo; on their screen.</>,
      <>In <L href="/change-reviews">Edit reviews</L> the manager sees each field&apos;s old and new value and can <strong>Accept</strong> or <strong>Revoke edit</strong>. Revoking puts the old values back. The editor is told either way.</>,
      <><strong>If you&apos;re a manager:</strong> you can narrow the list with <strong>Edited by</strong> (one person), tick several edits (or <strong>Select all</strong>) and use <strong>Accept selected</strong> or <strong>Revoke selected</strong> with one password.</>,
    ],
    flow: (
      <Flow title="An edit and its review"
        nodes={[{ label: "Edit a record", kind: "start" }, { label: "Confirm password" }, { label: "Saved", note: "and in the audit trail" }, { label: "Manager notified" },
          { label: "Manager accepts", kind: "check" }, { label: "Edit stays", kind: "end" }]}
        branches={[{ from: "Manager accepts", to: "Revoke edit: the old values come back and you're told." }]} />
    ),
  },
  {
    id: "leads", icon: "funnel", title: "Leads",
    intro: "A lead is someone who might buy but isn't a customer yet.",
    steps: [
      <>Leads arrive from web forms, Outlook emails or <L href="/leads/new">Add Lead</L>.</>,
      <>Web form submissions that look like spam wait in <L href="/leads/review-queue">Web form review</L>. <strong>Release</strong> genuine ones and <strong>Reject</strong> the rest. Rejected ones are kept for the record, not deleted.</>,
      <>Work the lead: set Status (New → Contacted → Qualified …), Source, Assigned to and Expected value.</>,
      <>When it&apos;s real, open the lead and use <strong>Convert lead</strong>. This creates the account, contact and (optionally) an opportunity, and keeps the history.</>,
    ],
    flow: (
      <Flow title="From lead to opportunity"
        nodes={[{ label: "Lead comes in", kind: "start", note: "form, email, manual" }, { label: "Looks genuine", kind: "check" }, { label: "Contact & qualify" },
          { label: "Real need", kind: "check" }, { label: "Convert lead", note: "account + contact + opportunity" }, { label: "Opportunity", kind: "end" }]}
        branches={[{ from: "Looks genuine", to: "Reject in Web form review (kept, not deleted)." },
          { from: "Real need", to: "Set status to Unqualified or Lost." }]} />
    ),
  },
  {
    id: "accounts", icon: "building", title: "Accounts and contacts",
    intro: "An account is a company; contacts are the people there.",
    steps: [
      <>Filter <L href="/accounts">Accounts</L> by type with the chips (Customer, Prospect, Partner…).</>,
      <>An account page shows its contacts, opportunities, quotes, cases, documents, tasks, activity timeline and the full <strong>audit trail</strong> of every change.</>,
      <>Nothing can be deleted. When a contact leaves, set their Status to Archived.</>,
    ],
  },
  {
    id: "opportunities", icon: "target", title: "Opportunities",
    intro: "An opportunity is a deal you're working on.",
    steps: [
      <>Move it through the stages with the stage bar: Lead Generated → Discovery → Qualified → Proposal Sent → Negotiation → Verbal Approval → Won / Lost. Probability follows the stage.</>,
      <>Opportunities above the approval limit need a sales manager&apos;s sign-off; one is raised automatically in <L href="/approvals">Approvals</L>.</>,
      <>Under <strong>What the customer asked for</strong>, set the quantity and price, then type the product&apos;s name, NDC or Material ID and pick it: it&apos;s added straight away. Not in the list? <strong>+ Add &ldquo;…&rdquo; as a new product</strong>. Each line shows the pack weight and size, and the total shows the total weight.</>,
      <>A product added to the opportunity is also added to the opportunity&apos;s <strong>Draft</strong> quotes (quotes already sent aren&apos;t changed).</>,
      <>Use <strong>Ask suppliers</strong> on a line (or <strong>Ask more suppliers</strong> on a sourcing request) to ask <strong>several suppliers about one product</strong> at once: tick the suppliers, add CC / BCC if needed, and each supplier gets its own <L href="/sourcing">Sourcing</L> request and its own email draft, so you can compare offers side by side.</>,
      <>On a sourcing request, the <strong>Supplier inquiry email</strong> is ready to edit: To, CC, BCC, subject and message. <strong>Save draft in Outlook</strong> puts it in your Outlook Drafts; open it from the CRM&apos;s <L href="/outlook?f=drafts">Outlook → Drafts</L> to change and <strong>Send</strong> it. Sending marks the request as Sent.</>,
      <>Set the forecast category (Pipeline, Best Case, Commit, Omitted) so the <L href="/forecast">Forecast</L> is right. Use <L href="/pipeline">Board view</L> to drag deals between stages.</>,
    ],
  },
  {
    id: "quotes", icon: "quote", title: "Quotes",
    intro: "Quotes are what you send the customer.",
    steps: [
      <>Create a quote with <strong>New quote</strong> on the opportunity: it starts with the opportunity&apos;s products already filled in. Add more by typing a product&apos;s name, NDC or Material ID; if it isn&apos;t in the Product Master, <strong>+ Add &ldquo;…&rdquo; as a new line</strong> adds a custom line.</>,
      <>Bill to and Ship to use the account&apos;s default address unless you choose Custom (or Same as bill to).</>,
      <>A discount above the limit needs a manager&apos;s approval before the quote can move past Submitted.</>,
      <>Use <strong>Email to customer</strong> to send it with the PDF attached, or <strong>PDF</strong> to download it. The email subject includes the opportunity ID, so replies can be matched to the deal. The PDF is an image, so its text can&apos;t be copied. It shows your company&apos;s logo and details, and the footer ends with &ldquo;Powered by Method365&rdquo;.</>,
      <>When the quote is <strong>Won</strong> or <strong>Accepted</strong>, click <strong>Create sales order</strong> (see Sales and purchase orders below).</>,
      <><L href="/pricing">Pricing</L> holds price books, customer contracts (a contract price beats the price book) and margin floors.</>,
    ],
    flow: (
      <Flow title="Quote status"
        nodes={[{ label: "Draft", kind: "start" }, { label: "Submitted" }, { label: "Discount OK", kind: "check", note: "within the limit or approved" }, { label: "Approved" },
          { label: "Issued", note: "Print / PDF" }, { label: "Pending feedback" }, { label: "Accepted → Won", kind: "end" }]}
        branches={[{ from: "Discount OK", to: "Waits for a manager's approval in Approvals." }]} />
    ),
  },
  {
    id: "products", icon: "box", title: "Product Master",
    intro: "Every product you sell, with its numbers, prices and storage needs.",
    steps: [
      <>Each product gets a <strong>Material ID</strong> automatically (MAT-00001…). The <strong>NDC / DIN number</strong> must be unique: the same number with or without dashes counts as a duplicate.</>,
      <><strong>Fill in from the official register</strong> on the product form: choose USA (FDA NDC Directory), Canada (Health Canada) or EU (EMA), type the NDC / DIN / EU MA number (e.g. EU/1/15/1024, or a pack's EU/1/15/1024/003) or the product name and click <strong>Look up</strong>. The title, NDC / DIN, manufacturer, dosage form, pack size and description are filled in; check them and add lot, expiry and prices.</>,
      <><strong>HTS code</strong>: after a register lookup a pop-up suggests the US HTS code from <L href="https://hts.usitc.gov/">hts.usitc.gov</L>, matched on the active substance (e.g. oseltamivir → 3004.90.92.04); click <strong>Use</strong>, or <strong>🔎 Find</strong> to search by substance, group or code. When you type a code yourself it is checked with the USITC: <em>Match</em>, <em>Not a match</em> (with the suggested code) or <em>Not found</em>. Products added from the pop-up in quotes, orders and drop-downs get the HTS code automatically when a line names the substance. <L href="/hts-check">HTS code check</L> (Product Master) checks every product at once and lists the ones that are missing, not found or not a match, with <strong>Use</strong> per product or <strong>Apply all suggestions</strong>.</>,
      <><strong>Copy product</strong> (asks for your password) opens a new product with every detail except the NDC / DIN number.</>,
      <>Each product has a <strong>Sales price</strong> (what the customer pays) and a <strong>Supplier price</strong> (what you pay). <L href="/pricing/products">Sales &amp; supplier prices</L> sets both for all products at once and shows the margin and each product&apos;s best supplier quote.</>,
      <>Also on each product: <strong>Temp. requirement</strong> (e.g. Refrigerated 2–8 °C), <strong>Weight (g)</strong> and <strong>Length / Width / Height (in)</strong> of one pack. You can type the weight in g, kg or lb; it's saved in grams. They show as columns in the product list.</>,
    ],
  },
  {
    id: "orders", icon: "truck", title: "Sales and purchase orders",
    intro: "From a won quote to the customer's sales order and your purchase orders to suppliers.",
    steps: [
      <>On a <strong>Won</strong> or <strong>Accepted</strong> quote click <strong>Create sales order</strong>. A <L href="/sales-orders">Sales order</L> (SO-00001…) is made with the quote&apos;s lines, prices, addresses and terms. Add the customer&apos;s PO number, ship date and status on the sales order.</>,
      <>On the sales order, under <strong>Create a purchase order</strong>, choose the supplier, tick the lines to order and confirm. A Draft <L href="/purchase-orders">Purchase order</L> (PO-00001…) is made at that supplier&apos;s current prices (Supplier prices), else the product&apos;s supplier price. Lines without a price show &ldquo;No price&rdquo;: enter the cost and <strong>Save lines</strong>.</>,
      <>Both have a <strong>PDF</strong> with your company branding. The company&apos;s sales order or purchase order terms, when set, print on the page after the order. On a purchase order, <strong>Email to supplier</strong> saves an Outlook draft with the PO table and PDF; the subject includes the PO number and the opportunity ID. The PO then shows as Sent.</>,
      <>Order lines are the order&apos;s own copy: changing the quote or product later doesn&apos;t change them. Edit them on the order and <strong>Save lines</strong> (asks for your password).</>,
      <>The opportunity, account, quote and supplier pages list their sales and purchase orders.</>,
    ],
    flow: (
      <Flow title="Won quote to supplier order"
        nodes={[{ label: "Quote Won / Accepted", kind: "start" }, { label: "Create sales order", note: "SO-…" }, { label: "Pick supplier & lines" },
          { label: "Purchase order", note: "PO-…, supplier prices" }, { label: "All lines priced", kind: "check" }, { label: "Email to supplier", note: "Outlook draft + PDF" }, { label: "Confirmed → Received", kind: "end" }]}
        branches={[{ from: "All lines priced", to: "Enter the missing costs on the PO and Save lines." }]} />
    ),
  },
  {
    id: "tickets", icon: "lifebuoy", title: "Support tickets",
    intro: "Something not working? Tell the support team.",
    steps: [
      <>Click <L href="/tickets/new">Raise a ticket</L> (in the menu under Help). Give it a subject, category and priority, say where it happened (page or record) and what happened. Copy any error message.</>,
      <>The support team replies in the ticket&apos;s <strong>Conversation</strong> and moves it through New → In Progress → Waiting for user → Resolved → Closed. When it says <em>Waiting for user</em>, they need an answer from you.</>,
      <>You&apos;re notified of every reply and change, and can reply on the ticket yourself. You only see your own tickets.</>,
    ],
  },
  {
    id: "tasks", icon: "check", title: "Tasks",
    intro: "Give work to yourself or a colleague, with or without a customer record.",
    steps: [
      <>Click <L href="/task-board">Tasks</L> → <strong>Add task</strong> (or <strong>+</strong> in the top bar). Give it a title, a <strong>Type</strong> (General, Follow-up, Call, Meeting, Email, Other), a due date and a priority.</>,
      <><strong>Related to</strong> is optional. Leave it as <em>None: a general task</em> for internal work such as &ldquo;Prepare the monthly report&rdquo;. Link it to an account, lead, opportunity, quote or case when it&apos;s about one; it then also shows on that record.</>,
      <>Choose who it&apos;s <strong>Assigned to</strong>: yourself or any colleague. They get a notification and an email.</>,
      <>The task board has <strong>Assigned to me</strong>, <strong>Assigned by me</strong> and (managers) <strong>My team</strong> views. Change status right in the list.</>,
    ],
    flow: (
      <Flow title="A task from start to done"
        nodes={[{ label: "Add task", kind: "start" }, { label: "About a customer record", kind: "check" }, { label: "Link it", note: "shows on the record" },
          { label: "Assign to someone" }, { label: "They're notified" }, { label: "In progress" }, { label: "Done", kind: "end" }]}
        branches={[{ from: "About a customer record", to: "Keep it as a General or Other task (no link), then assign it." }]} />
    ),
  },
  {
    id: "service", icon: "lifebuoy", title: "Cases, campaigns and documents",
    intro: "After the sale: service, marketing and files.",
    steps: [
      <><L href="/cases">Cases</L> track complaints, quality issues and requests with a priority and SLA date.</>,
      <><L href="/campaigns">Campaigns</L> record budget and spend for events, webinars and email programmes.</>,
      <><L href="/documents">Documents</L> list proposals, contracts and reports with a link to where the file lives.</>,
    ],
  },
  {
    id: "outlook", icon: "mail", title: "Outlook",
    intro: "Read and work your Microsoft 365 mail inside the CRM.",
    steps: [
      <>Open <L href="/outlook">Outlook</L> and click <strong>Connect Outlook</strong>, then sign in with Microsoft.</>,
      <>Pick a folder, then a message to see the whole thread as formatted in Outlook. The CRM shows whether the sender is already a contact, lead or account.</>,
      <>On a message: <strong>Reply</strong>, <strong>Reply all</strong>, <strong>Forward</strong>, <strong>Flag</strong>, <strong>Pin</strong>, <strong>Mark read / unread</strong>, <strong>Move to</strong> another folder, or <strong>Delete</strong> (moves it to Deleted Items).</>,
      <>Drafts open as an editable email (To, CC, BCC, subject, message) with <strong>Send</strong>, <strong>Save draft</strong> and <strong>Discard draft</strong>.</>,
      <>From the thread: <strong>Log email</strong> on a record, <strong>Create lead</strong>, <strong>Create contact</strong>, <strong>Raise case</strong> or create a <strong>Follow-up task</strong>.</>,
      <><strong>Create opportunity</strong> opens a <strong>draft</strong> opportunity filled in from the email. Nothing is created until you press <strong>Create opportunity</strong>; then the email goes on its timeline. <strong>Cancel</strong> creates nothing.</>,
      <><strong>Inside Outlook itself:</strong> once your administrator installs the <strong>Method365 CRM</strong> add-in, click it on the Outlook ribbon. While reading an email it shows the sender&apos;s CRM records and lets you log the email or create an opportunity, lead, contact, account, case or task; while writing one it adds a product table, a quote PDF or your CRM signature. Sign in once with your CRM email and password.</>,
    ],
    tip: <>If the page says &ldquo;Not configured&rdquo;, an administrator still needs to register the app with Microsoft 365.</>,
  },
  {
    id: "activity", icon: "calendar", title: "Activities and calendar",
    intro: "Keep track of what you did and what's next.",
    steps: [
      <>Log calls, emails, meetings and notes from any record&apos;s <strong>Activity</strong> panel.</>,
      <><L href="/calendar">Calendar</L> shows activities and due tasks by month, week or day. With Outlook connected, your Outlook meetings appear too.</>,
    ],
  },
  {
    id: "insights", icon: "chart", title: "Reports and forecast",
    intro: "Numbers for the records you can see.",
    steps: [
      <><L href="/analytics">Analytics</L> charts revenue, pipeline, lead sources and owner performance.</>,
      <><L href="/reports">Reports</L> has tables for pipeline, leads going cold, case aging, approvals, campaign spend, workload and data quality.</>,
      <><L href="/forecast">Forecast</L> splits commit, best case and pipeline by owner, stage, account or month.</>,
    ],
  },
  {
    id: "medicines", icon: "file", title: "Medicines training",
    intro: "How medicines work and a searchable drug directory. Everyone can open it, from the CRM or HRM menu.",
    steps: [
      <>Open <L href="/medicines">Medicines training</L> and work through the sections in its own menu: pharmacology, classes, therapeutic areas, biologics, regulation and the glossary.</>,
      <>In the <strong>Drug directory</strong>, search by generic name, brand, class or condition, and filter by therapeutic area, product type, generic, biosimilars or controlled substance.</>,
      <>Links to FDA sites open in a new tab. The module is for training and reference: check the current FDA label, the protocol or the SOP before a decision.</>,
    ],
  },
];

/* ---------- HRM ---------- */

const HRM_SECTIONS: Section[] = [
  {
    id: "hrm-start", icon: "users", title: "The HRM portal",
    intro: "Attendance, leave, timesheets, expenses, assets and your HR records.",
    steps: [
      <>Use <strong>Switch to HRM</strong> at the bottom of the left menu (and <strong>Switch to CRM</strong> to go back). The menu, search and notifications change to that portal, and it opens on the one you used last.</>,
      <>In the HRM menu, <strong>Leave</strong> is your leave requests, <strong>Payroll</strong> your payslips and <strong>Documents</strong> your HR documents.</>,
      <>The <L href="/hrm">Dashboard</L> reminds you in amber when something is waiting: enrol your Face ID, confirm an asset you&apos;ve been given, or add your personal and emergency details.</>,
      <><strong>Turn on browser alerts</strong> on the dashboard to get pop-up notices even when the page is in the background.</>,
    ],
  },
  {
    id: "checkin", icon: "clock", title: "Checking in and out",
    intro: "Check in on the HRM Dashboard when you start, and check out when you finish.",
    steps: [
      <>First enrol your face once on <L href="/face-id">Face ID</L>: <strong>Enrol my Face ID</strong> takes five pictures. Sit in good light, alone, and move your head a little between them. To enrol again, ask your manager or HR to reset it.</>,
      <>On the <L href="/hrm">Dashboard</L>, under <strong>My day</strong>, press <strong>Check in</strong>. Allow the browser to use your location and camera. You must be inside your work location&apos;s area (unless the Dashboard says you can check in from anywhere), and your face must match. You can check in once a day; your manager is told.</>,
      <>Use your <strong>phone</strong> if you can. Computers without GPS often guess the location wrongly and the check-in is refused.</>,
      <>Breaks: <strong>Lunch break</strong> (once a day, 60 minutes) or <strong>Short break</strong> (15 minutes), then <strong>End break</strong>. If a break runs over, the timer turns red and your manager is told.</>,
      <>While you&apos;re checked in, your location is checked once a minute. If you leave the work location, you see &ldquo;Your manager has been told.&rdquo; If no location arrives for 15 minutes, your manager gets a &ldquo;Tracking lost&rdquo; alert. Keep the HRM page open on your phone or computer. Breaks pause these alerts.</>,
      <><strong>Check out</strong> asks <em>What did you do today?</em> (at least 10 characters; your manager reads it). Then <strong>Check out now</strong> checks your location and face again.</>,
      <><L href="/attendance">Attendance</L> lists your days: in, out, breaks, net hours and away alerts. You can&apos;t change them yourself; if one is wrong, ask your manager or HR.</>,
    ],
    flow: (
      <Flow title="A working day"
        nodes={[{ label: "Check in", kind: "start" }, { label: "At work location", kind: "check", note: "or home on a work from home day" }, { label: "Face matches", kind: "check" },
          { label: "Working", note: "location checked every minute" }, { label: "Breaks" }, { label: "Daily update" }, { label: "Check out", kind: "end" }]}
        branches={[{ from: "At work location", to: "Refused, with how far away you are. Move closer or use your phone." },
          { from: "Face matches", to: "Refused and your manager is alerted. Try again in good light." }]} />
    ),
  },
  {
    id: "leave", icon: "calendar", title: "Leave and holidays",
    intro: "Ask for time off and see who's away.",
    steps: [
      <>Click <strong>Apply for leave</strong> on the Dashboard or <L href="/leave-requests/new">New leave request</L>. Choose Paid, Sick, Casual or Unpaid leave, the From and To dates and a reason. Working days are counted for you, without holidays: Monday to Saturday in India (Sunday off), Monday to Friday elsewhere. A <strong>Half day</strong> has the same From and To date and counts as 0.5.</>,
      <>The card at the top of <L href="/leave-requests">Leave</L> shows your paid leave available, how much you&apos;ve built up and used, what&apos;s waiting for approval and your sick leave left. <L href="/leave-policy">Read the full leave policy</L> for the rules.</>,
      <>A request can&apos;t overlap another one, and paid leave can&apos;t go over what you&apos;ve built up.</>,
      <>Your manager (or HR) approves or rejects it, and you&apos;re told either way. Changing the dates of approved leave sends it back for approval.</>,
      <>To cancel, edit the request and set Status to <strong>Cancelled</strong>. Leave that has already started can&apos;t be cancelled; ask your manager or HR.</>,
      <><L href="/holidays">Holidays</L> shows the year&apos;s public, company and optional holidays for your country, with your approved leave. <L href="/team-calendar">Team calendar</L> shows the month&apos;s leave and work from home days for you, your team and your manager.</>,
    ],
    flow: (
      <Flow title="A leave request"
        nodes={[{ label: "Apply for leave", kind: "start" }, { label: "Enough balance, no overlap", kind: "check" }, { label: "Pending" },
          { label: "Manager approves", kind: "check" }, { label: "Approved", kind: "end", note: "on the team calendar" }]}
        branches={[{ from: "Enough balance, no overlap", to: "Not saved: change the dates or the leave type." },
          { from: "Manager approves", to: "Rejected, with the manager's note. You're told." }]} />
    ),
  },
  {
    id: "wfh", icon: "home", title: "Work from home",
    intro: "Ask to work from home on given days. It doesn't use any leave.",
    steps: [
      <>Click <strong>Apply for work from home</strong> on the Dashboard or the Leave page.</>,
      <>Give the dates, your <strong>Home address</strong> and put the pin on your home with <strong>Find on map</strong>, <strong>Use my current location</strong> (best when you&apos;re at home) or <strong>Get coordinates from address</strong>. Add your work plan under <strong>Reason / work plan</strong>, then <strong>Submit work from home request</strong>.</>,
      <>Your manager or HR approves it. On approved days the Dashboard says you&apos;re working from home, and you can check in within about 150 m of your home pin (or at the office as usual). Your location is tracked from home in the same way.</>,
      <>Changing the home address after approval sends the request back for approval. You still fill in your timesheet on those days.</>,
    ],
  },
  {
    id: "timesheets", icon: "report", title: "Timesheets",
    intro: "One timesheet a day: what you worked on and for how long.",
    steps: [
      <>On <L href="/timesheets">Timesheet</L> click <strong>Fill in today&apos;s timesheet</strong>. For each row choose the <strong>Project</strong>, type the task and the <strong>Hours</strong>; add the number of receiving and outgoing if they apply. <strong>+ Add row</strong> adds more.</>,
      <>Press <strong>Submit</strong>. No future dates, and at most 24 hours in a day.</>,
      <>Your manager approves or rejects it. A rejected timesheet shows the manager&apos;s comment: fix it and <strong>Resubmit</strong>. Approved timesheets are locked.</>,
      <>Your manager sees who hasn&apos;t submitted today (people on approved leave aren&apos;t listed).</>,
    ],
  },
  {
    id: "expenses", icon: "quote", title: "Expense claims",
    intro: "Claim back money you spent for work.",
    steps: [
      <>On <L href="/expenses">Expenses</L> click <strong>New claim</strong>: date, category, amount, currency, merchant and a description.</>,
      <>Attach the receipt (photo or PDF, up to 10 MB). No receipt? Pick <strong>No receipt</strong> and say why; your manager is told.</>,
      <>Press <strong>Submit claim</strong>. Your manager or HR approves or rejects it (with a reason), and you&apos;re told. While it&apos;s still Submitted you can <strong>Withdraw this claim</strong>.</>,
      <>When it&apos;s paid you&apos;re asked <em>Did you receive the money?</em>: answer <strong>Yes, I received it</strong> or <strong>I haven&apos;t received it</strong>.</>,
    ],
    flow: (
      <Flow title="An expense claim"
        nodes={[{ label: "New claim", kind: "start" }, { label: "Submitted" }, { label: "Approved", kind: "check" }, { label: "Reimbursed" }, { label: "You confirm you got it", kind: "end" }]}
        branches={[{ from: "Approved", to: "Rejected with a reason. You're told." }]} />
    ),
  },
  {
    id: "assets", icon: "box", title: "Assets (laptops, phones and other equipment)",
    intro: "Equipment the company gives you.",
    steps: [
      <>When something is assigned to you, open <L href="/assets">Assets</L> → <strong>My assets</strong> and use <strong>Confirm you&apos;ve received it</strong>: type the model number printed on it, add a photo and its condition, then <strong>Confirm receipt</strong>. If the model number doesn&apos;t match, your manager is alerted.</>,
      <>Need something? <strong>Request an asset</strong>: what you need, why, the priority, where to buy it and the estimated price, then <strong>Send request</strong>. Your manager decides within 2 working days, or it goes to management. You can withdraw it while it&apos;s Pending.</>,
      <>Broken, lost or needs service? Open the asset and use <strong>Report a problem</strong> (with a photo if you can). Your manager is told and you&apos;re kept updated.</>,
    ],
  },
  {
    id: "my-records", icon: "file", title: "Payslips, documents and my details",
    intro: "Your own HR records. Only you, your manager and HR can see them.",
    steps: [
      <><L href="/payslips">Payroll</L> lists your payslips by month. Open one and <strong>Download</strong> the PDF. You&apos;re told when a new one is added.</>,
      <><L href="/hr-documents">Documents</L> holds your offer letter and other HR papers. You can <strong>Upload a document</strong> yourself (cover letter or ID proof: JPG, PNG, WebP or PDF, up to 10 MB) and remove the ones you uploaded.</>,
      <><L href="/my-details">My details</L>: your blood group, local and permanent address and up to five family or emergency contacts (at least one). Press <strong>Save details</strong>. The Dashboard reminds you until they&apos;re filled in.</>,
    ],
  },
  {
    id: "training", icon: "check", title: "Playbook training",
    intro: "Company playbooks everyone needs to read, such as how we move a kit from supplier to patient.",
    steps: [
      <><L href="/training">Playbook training</L> lists each playbook with <strong>To read</strong> or <strong>Read</strong>. The Dashboard reminds you while one is waiting.</>,
      <>Open a playbook. It can be a web page, slides, a PDF, a video, audio or another file. Most open right in the page; if one doesn&apos;t, press <strong>Download</strong>. For a web page, <strong>Open full screen</strong> uses the whole screen and <strong>Back to HRM</strong> (bottom left) brings you back.</>,
      <>When you&apos;ve finished it, tick <strong>I have read this playbook successfully</strong> (or watched, for a video), add a comment if you have a question, and press <strong>Confirm I&apos;ve read it</strong>. A green tick shows it&apos;s done. Comments go to the admin as a support ticket, and you can send more later.</>,
      <>If a playbook is updated it shows <strong>Updated: read again</strong>. Read it and confirm again.</>,
    ],
  },
  {
    id: "team-hrm", icon: "contact", title: "Who's available and the team directory",
    intro: "See who's in, on a break, away or off today.",
    steps: [
      <><L href="/availability">Who&apos;s available</L> shows everyone (or <strong>My team</strong>) as Available, On break, Away from location, On leave, Checked out or Not checked in. It refreshes every 30 seconds.</>,
      <><L href="/directory">Team directory</L> lists names, job titles, departments, work emails and managers. Search it or switch between <strong>My team</strong> and <strong>Everyone</strong>.</>,
    ],
  },
];

export default async function Guide() {
  const user = await requireUser();
  const portal = readPortal((await cookies()).get(PORTAL_COOKIE)?.value);
  const hrm = MODULES.some((m) => m.group === "HRM" && moduleLevel(user.role, m.key) !== "none");
  // The portal you're in comes first. HRM is only shown to people who can open it.
  const parts = [{ id: "crm", title: "CRM", sections: SECTIONS }, ...(hrm ? [{ id: "hrm", title: "HRM", sections: HRM_SECTIONS }] : [])];
  if (portal === "hrm") parts.reverse();
  return (
    <div className="max-w-5xl">
      <div className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight">User guide</h1>
        <p className="text-ink-2">How to use {APP_NAME}{hrm ? ": the CRM (customers, sales and orders) and the HRM portal (attendance, leave and your HR records)" : ""}. You&apos;re signed in as a {roleLabel(user.role)}. {PROVIDED_BY}.</p>
      </div>

      {parts[0].id === "crm" && <Card className="mb-5" title="The sales workflow">
        <Flow title="From first contact to closed deal"
          nodes={[{ label: "Capture lead", kind: "start" }, { label: "Spam check" }, { label: "Qualify" }, { label: "Convert" }, { label: "Opportunity" },
            { label: "Product lines & sourcing" }, { label: "Quote" }, { label: "Approval", kind: "check", note: "large deal or discount" }, { label: "Won" },
            { label: "Sales order" }, { label: "Purchase orders", kind: "end" }]}
          branches={[{ from: "Approval", to: "The manager is asked in Approvals; the deal or quote waits until they decide." }]} />
        <p className="mt-3 text-xs text-ink-3">
          Colours: <span className="rounded bg-accent px-1.5 text-accent-ink">start</span>{" "}
          <span className="rounded bg-warn-soft px-1.5 text-warn">question</span>{" "}
          <span className="rounded bg-[var(--good-soft)] px-1.5 text-good">finish</span>
        </p>
      </Card>}

      <div className="grid gap-5 lg:grid-cols-[200px_1fr]">
        <nav className="lg:sticky lg:top-20 lg:self-start" aria-label="Guide sections">
          {parts.map((p) => (
            <div key={p.id} className="mb-3">
              {parts.length > 1 && <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-ink-3">{p.title}</p>}
              <ul className="space-y-0.5 text-sm">
                {p.sections.map((s) => (
                  <li key={s.id}><a href={`#${s.id}`} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink"><Icon name={s.icon} size={15} />{s.title}</a></li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="min-w-0 space-y-5">
          {parts.map((p) => [
            parts.length > 1 && <h2 key={p.id} id={p.id} className="scroll-mt-20 pt-2 text-lg font-semibold tracking-tight">{p.title === "CRM" ? "CRM: customers, sales and orders" : "HRM: attendance, leave and your records"}</h2>,
            ...p.sections.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-20 rounded-xl border border-line bg-surface p-5">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <span className="grid h-7 w-7 place-items-center rounded-md bg-accent-soft text-accent"><Icon name={s.icon} size={15} /></span>{s.title}
              </h2>
              <p className="mt-1 text-ink-2">{s.intro}</p>
              <ol className="mt-3 list-decimal space-y-1.5 pl-5">{s.steps.map((st, i) => <li key={i}>{st}</li>)}</ol>
              {s.flow}
              {s.tip && <p className="mt-3 rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">{s.tip}</p>}
            </section>
            )),
          ])}
        </div>
      </div>
    </div>
  );
}
