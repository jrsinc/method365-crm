import "server-only";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { seed } from "./seed";
import { RESOURCES } from "./resources";
import { CREATED_BY_TABLES, ROLE_LABELS, ROLE_PERMISSIONS, SCHEMA_VERSION, SYSTEM_ADMIN_EMAIL } from "./config";

const DB_PATH = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "crm.db");

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  two_factor INTEGER NOT NULL DEFAULT 0,
  avatar_color TEXT NOT NULL DEFAULT '#2a78d6',
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS login_challenges (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  user_id TEXT,
  step TEXT NOT NULL,
  otp_hash TEXT,
  otp_expires_at TEXT,
  otp_attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS numbering (
  entity TEXT PRIMARY KEY,
  prefix TEXT NOT NULL,
  next_number INTEGER NOT NULL DEFAULT 1,
  padding INTEGER NOT NULL DEFAULT 5
);

CREATE TABLE IF NOT EXISTS currencies (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  rate REAL NOT NULL DEFAULT 1,
  is_base INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  number TEXT,
  name TEXT NOT NULL,
  type TEXT,
  industry TEXT,
  website TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  country TEXT,
  employees INTEGER,
  annual_revenue REAL,
  description TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  number TEXT,
  first_name TEXT NOT NULL,
  last_name TEXT,
  email TEXT,
  phone TEXT,
  mobile TEXT,
  title TEXT,
  department TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  city TEXT,
  country TEXT,
  description TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS web_forms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  title TEXT,
  fields TEXT NOT NULL DEFAULT '["first_name","last_name","email"]',
  lead_source TEXT DEFAULT 'Web Form',
  success_message TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  number TEXT,
  first_name TEXT NOT NULL,
  last_name TEXT,
  company TEXT,
  title TEXT,
  email TEXT,
  phone TEXT,
  source TEXT,
  status TEXT NOT NULL DEFAULT 'New',
  rating TEXT,
  estimated_value REAL,
  city TEXT,
  country TEXT,
  description TEXT,
  web_form_id TEXT REFERENCES web_forms(id) ON DELETE SET NULL,
  score INTEGER,
  held INTEGER NOT NULL DEFAULT 0,
  held_reason TEXT,
  converted_contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
  converted_deal_id TEXT,
  converted_at TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS deals (
  id TEXT PRIMARY KEY,
  number TEXT,
  name TEXT NOT NULL,
  account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
  stage TEXT NOT NULL DEFAULT 'Prospecting',
  amount REAL,
  currency TEXT,
  probability INTEGER,
  forecast_category TEXT DEFAULT 'Pipeline',
  close_date TEXT,
  source TEXT,
  next_step TEXT,
  description TEXT,
  closed_at TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  sku TEXT,
  name TEXT NOT NULL,
  category TEXT,
  type TEXT NOT NULL DEFAULT 'Product',
  family TEXT,
  manufacturer TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  unit_cost REAL,
  unit_price REAL NOT NULL DEFAULT 0,
  currency TEXT,
  tax_rate REAL,
  active INTEGER NOT NULL DEFAULT 1,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS quotes (
  id TEXT PRIMARY KEY,
  number TEXT,
  subject TEXT NOT NULL,
  deal_id TEXT REFERENCES deals(id) ON DELETE SET NULL,
  account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'Draft',
  currency TEXT,
  valid_until TEXT,
  discount_pct REAL NOT NULL DEFAULT 0,
  tax_pct REAL NOT NULL DEFAULT 0,
  subtotal REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  terms TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS quote_items (
  id TEXT PRIMARY KEY,
  quote_id TEXT NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  quantity REAL NOT NULL DEFAULT 1,
  unit_price REAL NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  number TEXT,
  title TEXT NOT NULL,
  due_date TEXT,
  priority TEXT NOT NULL DEFAULT 'Normal',
  status TEXT NOT NULL DEFAULT 'Open',
  description TEXT,
  related_type TEXT,
  related_id TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT,
  occurred_at TEXT NOT NULL,
  duration_min INTEGER,
  related_type TEXT,
  related_id TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  user_email TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  detail TEXT,
  ip TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY, number TEXT, subject TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'Service Request',
  priority TEXT NOT NULL DEFAULT 'Medium', status TEXT NOT NULL DEFAULT 'New',
  account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL, contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
  deal_id TEXT REFERENCES deals(id) ON DELETE SET NULL, product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  lot_number TEXT, sla_due TEXT, description TEXT, resolution TEXT, closed_at TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sales_orders (
  id TEXT PRIMARY KEY, number TEXT, quote_id TEXT REFERENCES quotes(id) ON DELETE SET NULL,
  deal_id TEXT REFERENCES deals(id) ON DELETE SET NULL, account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL, status TEXT NOT NULL DEFAULT 'Draft', order_date TEXT, customer_po TEXT,
  currency TEXT, payment_terms TEXT, incoterm TEXT, bill_to TEXT, ship_to TEXT, expected_ship_date TEXT,
  subtotal REAL NOT NULL DEFAULT 0, discount_pct REAL NOT NULL DEFAULT 0, tax_pct REAL NOT NULL DEFAULT 0, handling_charge REAL,
  total REAL NOT NULL DEFAULT 0, erp_number TEXT, notes TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL, created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sales_order_items (
  id TEXT PRIMARY KEY, sales_order_id TEXT NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL, description TEXT NOT NULL,
  material_id_type TEXT, material_id TEXT, manufacturer TEXT, pack_size TEXT, uom TEXT, lot_number TEXT, expiry TEXT,
  quantity REAL NOT NULL DEFAULT 1, unit_price REAL NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY, number TEXT, supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  sales_order_id TEXT REFERENCES sales_orders(id) ON DELETE SET NULL, deal_id TEXT REFERENCES deals(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'Draft', order_date TEXT, expected_date TEXT, supplier_ref TEXT,
  currency TEXT, payment_terms TEXT, incoterm TEXT, ship_to TEXT,
  subtotal REAL NOT NULL DEFAULT 0, shipping_cost REAL, total REAL NOT NULL DEFAULT 0, notes TEXT, email_draft_id TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL, created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id TEXT PRIMARY KEY, purchase_order_id TEXT NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL, description TEXT NOT NULL,
  material_id_type TEXT, material_id TEXT, manufacturer TEXT, pack_size TEXT, uom TEXT, lot_number TEXT, expiry TEXT,
  quantity REAL NOT NULL DEFAULT 1, unit_price REAL NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY, number TEXT, subject TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'Problem / error',
  priority TEXT NOT NULL DEFAULT 'Medium', status TEXT NOT NULL DEFAULT 'New', page_url TEXT, description TEXT, resolution TEXT,
  assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL, created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL, body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'Outreach', status TEXT NOT NULL DEFAULT 'Planned',
  channel TEXT, start_date TEXT, end_date TEXT, budget REAL, actual_cost REAL, expected_leads INTEGER, description TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY, policy TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Pending',
  related_type TEXT, related_id TEXT, raised_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  waiting_on TEXT, steps_done INTEGER NOT NULL DEFAULT 0, steps_total INTEGER NOT NULL DEFAULT 1,
  due_date TEXT, decided_by TEXT REFERENCES users(id) ON DELETE SET NULL, decided_at TEXT, comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY, number TEXT, name TEXT NOT NULL, category TEXT, status TEXT NOT NULL DEFAULT 'Active',
  contact_name TEXT, email TEXT, phone TEXT, website TEXT, city TEXT, country TEXT,
  payment_terms TEXT, lead_time_days INTEGER, notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sourcing_requests (
  id TEXT PRIMARY KEY, number TEXT, supplier TEXT NOT NULL,
  deal_id TEXT REFERENCES deals(id) ON DELETE SET NULL, product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  quantity REAL, status TEXT NOT NULL DEFAULT 'Draft', offer_price REAL, lead_time_days INTEGER, reply_due TEXT, notes TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'Other', file_type TEXT,
  account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL, access TEXT NOT NULL DEFAULT 'Team',
  size_kb REAL, version INTEGER NOT NULL DEFAULT 1, url TEXT, description TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS price_books (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, region TEXT, currency TEXT, segment TEXT, valid_from TEXT, valid_to TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS price_entries (
  id TEXT PRIMARY KEY, price_book_id TEXT NOT NULL REFERENCES price_books(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE, min_qty REAL NOT NULL DEFAULT 1, price REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS supplier_prices (
  id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE, price REAL NOT NULL, currency TEXT,
  min_qty REAL NOT NULL DEFAULT 1, lead_time_days INTEGER, valid_to TEXT, notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS contracts (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL, price REAL, valid_from TEXT, valid_to TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS margin_floors (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, segment TEXT, product_type TEXT, min_margin_pct REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS migration_runs (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, source_system TEXT, entity TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Draft',
  source_count INTEGER, loaded_count INTEGER, rejected_count INTEGER, notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS deal_lines (
  id TEXT PRIMARY KEY, deal_id TEXT NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL, description TEXT NOT NULL,
  quantity REAL NOT NULL DEFAULT 1, target_price REAL, position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS email_links (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, payload TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS mailbox_connections (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT, access_token TEXT NOT NULL, refresh_token TEXT, expires_at INTEGER NOT NULL,
  connected_at TEXT NOT NULL DEFAULT (datetime('now')), last_sync_at TEXT, last_error TEXT
);

CREATE TABLE IF NOT EXISTS notifications (  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, href TEXT, read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_leads_owner ON leads(owner_id);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);
CREATE INDEX IF NOT EXISTS idx_contacts_account ON contacts(account_id);
CREATE INDEX IF NOT EXISTS idx_deals_stage ON deals(stage);
CREATE INDEX IF NOT EXISTS idx_deals_account ON deals(account_id);
CREATE INDEX IF NOT EXISTS idx_tasks_owner ON tasks(owner_id, status);
CREATE INDEX IF NOT EXISTS idx_tasks_related ON tasks(related_type, related_id);
CREATE INDEX IF NOT EXISTS idx_activities_related ON activities(related_type, related_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_activities_when ON activities(occurred_at);
CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date);

-- HRM portal
CREATE TABLE IF NOT EXISTS hr_departments (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, head_id TEXT REFERENCES users(id) ON DELETE SET NULL, description TEXT,
  deactivated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS hr_employees (
  id TEXT PRIMARY KEY, number TEXT, first_name TEXT NOT NULL, last_name TEXT,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL, department_id TEXT REFERENCES hr_departments(id) ON DELETE SET NULL,
  job_title TEXT, manager_id TEXT REFERENCES users(id) ON DELETE SET NULL, employment_type TEXT, status TEXT NOT NULL DEFAULT 'Active',
  joining_date TEXT, leaving_date TEXT, work_email TEXT, phone TEXT, date_of_birth TEXT, address TEXT,
  emergency_contact TEXT, emergency_phone TEXT, annual_leave_days REAL, sick_leave_days REAL, notes TEXT,
  deactivated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS hr_leave (
  id TEXT PRIMARY KEY, owner_id TEXT REFERENCES users(id) ON DELETE SET NULL, leave_type TEXT NOT NULL,
  start_date TEXT NOT NULL, end_date TEXT NOT NULL, days REAL, reason TEXT, status TEXT NOT NULL DEFAULT 'Pending',
  decided_by TEXT REFERENCES users(id) ON DELETE SET NULL, decided_at TEXT, decision_note TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL, deactivated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS hr_holidays (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, date TEXT NOT NULL, type TEXT, notes TEXT, deactivated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS hr_attendance (
  id TEXT PRIMARY KEY, owner_id TEXT REFERENCES users(id) ON DELETE SET NULL, date TEXT NOT NULL,
  check_in TEXT, check_out TEXT, hours REAL, status TEXT NOT NULL DEFAULT 'Present', notes TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL, deactivated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hr_employees_user ON hr_employees(user_id);
CREATE INDEX IF NOT EXISTS idx_hr_leave_owner ON hr_leave(owner_id, start_date);
CREATE INDEX IF NOT EXISTS idx_hr_leave_dates ON hr_leave(start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_hr_attendance_owner ON hr_attendance(owner_id, date);
CREATE INDEX IF NOT EXISTS idx_hr_holidays_date ON hr_holidays(date);
CREATE TABLE IF NOT EXISTS hr_locations (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, address TEXT, latitude REAL, longitude REAL, radius_m REAL NOT NULL DEFAULT 200,
  notes TEXT, deactivated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Face ID: the enrolled face samples (128 numbers each). Never sent to the browser.
CREATE TABLE IF NOT EXISTS hr_faces (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, descriptors TEXT NOT NULL, samples INTEGER NOT NULL,
  enrolled_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS hr_breaks (
  id TEXT PRIMARY KEY, attendance_id TEXT NOT NULL REFERENCES hr_attendance(id) ON DELETE CASCADE,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL, kind TEXT NOT NULL, started_at TEXT NOT NULL, ended_at TEXT,
  minutes REAL, overrun_notified INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS hr_location_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, attendance_id TEXT NOT NULL REFERENCES hr_attendance(id) ON DELETE CASCADE,
  at TEXT NOT NULL DEFAULT (datetime('now')), kind TEXT NOT NULL, lat REAL, lng REAL, accuracy REAL, distance_m REAL, note TEXT
);
-- Check-in / check-out snapshots, kept for audit.
CREATE TABLE IF NOT EXISTS hr_photos (
  id TEXT PRIMARY KEY, attendance_id TEXT NOT NULL REFERENCES hr_attendance(id) ON DELETE CASCADE, kind TEXT NOT NULL,
  data BLOB NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Personal and emergency details: seen only by the employee, their own manager and HR.
CREATE TABLE IF NOT EXISTS hr_personal (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, blood_group TEXT, local_address TEXT, permanent_address TEXT,
  same_as_local INTEGER NOT NULL DEFAULT 0, contacts TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL
);
-- Uploaded HR files (documents, receipts, payslip PDFs), kept in the database so backups include them.
CREATE TABLE IF NOT EXISTS hr_files (
  id TEXT PRIMARY KEY, owner_id TEXT REFERENCES users(id) ON DELETE SET NULL, kind TEXT NOT NULL, name TEXT NOT NULL,
  mime TEXT NOT NULL, size INTEGER NOT NULL, data BLOB NOT NULL, uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS hr_documents (
  id TEXT PRIMARY KEY, owner_id TEXT REFERENCES users(id) ON DELETE SET NULL, doc_type TEXT NOT NULL, title TEXT NOT NULL,
  notes TEXT, file_id TEXT NOT NULL REFERENCES hr_files(id), uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), deactivated_at TEXT
);
CREATE TABLE IF NOT EXISTS hr_timesheets (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, date TEXT NOT NULL, notes TEXT,
  total_hours REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'Submitted', comment TEXT,
  decided_by TEXT REFERENCES users(id) ON DELETE SET NULL, decided_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, date)
);
-- Projects people log time against; the project owner sees everyone's time on it.
CREATE TABLE IF NOT EXISTS hr_projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, project_owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'Active', description TEXT, deactivated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS hr_timesheet_rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT, timesheet_id TEXT NOT NULL REFERENCES hr_timesheets(id) ON DELETE CASCADE,
  project TEXT NOT NULL, task TEXT, hours REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS hr_expenses (
  id TEXT PRIMARY KEY, number TEXT, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, date TEXT NOT NULL,
  category TEXT NOT NULL, amount REAL NOT NULL, currency TEXT NOT NULL, merchant TEXT, description TEXT NOT NULL,
  receipt_file_id TEXT REFERENCES hr_files(id), no_receipt INTEGER NOT NULL DEFAULT 0, no_receipt_reason TEXT,
  status TEXT NOT NULL DEFAULT 'Submitted', decided_by TEXT REFERENCES users(id) ON DELETE SET NULL, decided_at TEXT, reject_reason TEXT,
  reimbursed_by TEXT REFERENCES users(id) ON DELETE SET NULL, reimbursed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS hr_payslips (
  id TEXT PRIMARY KEY, owner_id TEXT REFERENCES users(id) ON DELETE SET NULL, month TEXT NOT NULL, currency TEXT,
  basic REAL, allowances REAL, deductions REAL, net REAL, notes TEXT, file_id TEXT REFERENCES hr_files(id),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL, deactivated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hr_docs_owner ON hr_documents(owner_id);
CREATE INDEX IF NOT EXISTS idx_hr_ts_date ON hr_timesheets(date, status);
CREATE INDEX IF NOT EXISTS idx_hr_exp_owner ON hr_expenses(owner_id, status);
CREATE INDEX IF NOT EXISTS idx_hr_pay_owner ON hr_payslips(owner_id, month);
-- Playbook training: HR uploads a playbook (a self-contained HTML page); employees read it and confirm.
-- A new upload raises the version, so everyone is asked to read it again.
CREATE TABLE IF NOT EXISTS hr_playbooks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT, html TEXT NOT NULL, size INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1, file_name TEXT, created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL, deactivated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS hr_playbook_reads (
  playbook_id TEXT NOT NULL REFERENCES hr_playbooks(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version INTEGER NOT NULL, read_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (playbook_id, user_id)
);
INSERT OR IGNORE INTO numbering (entity, prefix, next_number, padding) VALUES ('expenses', 'EXP-', 1, 5);
-- Assets: the inventory, who holds what (with receipt confirmation), requests and damage tickets.
CREATE TABLE IF NOT EXISTS hr_assets (
  id TEXT PRIMARY KEY, tag TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category TEXT NOT NULL, model_number TEXT NOT NULL, serial_number TEXT,
  purchase_date TEXT, cost REAL, currency TEXT, condition TEXT NOT NULL DEFAULT 'New', photo_file_id TEXT REFERENCES hr_files(id),
  scope TEXT NOT NULL DEFAULT 'Personal', location_id TEXT REFERENCES hr_locations(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'Available', holder_id TEXT REFERENCES users(id) ON DELETE SET NULL, notes TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS hr_asset_assignments (
  id TEXT PRIMARY KEY, asset_id TEXT NOT NULL REFERENCES hr_assets(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT, assigned_by TEXT REFERENCES users(id) ON DELETE SET NULL, assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  status TEXT NOT NULL DEFAULT 'Awaiting receipt', received_at TEXT, received_model TEXT, received_serial TEXT, received_condition TEXT,
  received_note TEXT, received_photo_id TEXT REFERENCES hr_files(id), returned_at TEXT, return_condition TEXT, return_note TEXT,
  returned_by TEXT REFERENCES users(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS hr_asset_requests (
  id TEXT PRIMARY KEY, number TEXT, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, category TEXT NOT NULL, item TEXT NOT NULL,
  reason TEXT NOT NULL, priority TEXT NOT NULL DEFAULT 'Normal', scope TEXT NOT NULL DEFAULT 'Personal',
  location_id TEXT REFERENCES hr_locations(id) ON DELETE SET NULL, sourcing TEXT NOT NULL, est_amount REAL, currency TEXT,
  status TEXT NOT NULL DEFAULT 'Pending', due_at TEXT NOT NULL, escalated_at TEXT,
  decided_by TEXT REFERENCES users(id) ON DELETE SET NULL, decided_at TEXT, decision_note TEXT,
  asset_id TEXT REFERENCES hr_assets(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS hr_asset_tickets (
  id TEXT PRIMARY KEY, number TEXT, asset_id TEXT NOT NULL REFERENCES hr_assets(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, type TEXT NOT NULL, severity TEXT NOT NULL, description TEXT NOT NULL,
  photo_file_id TEXT REFERENCES hr_files(id), status TEXT NOT NULL DEFAULT 'Open', resolution TEXT,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hr_assets_holder ON hr_assets(holder_id, status);
CREATE INDEX IF NOT EXISTS idx_hr_asg_asset ON hr_asset_assignments(asset_id, assigned_at);
CREATE INDEX IF NOT EXISTS idx_hr_asg_user ON hr_asset_assignments(user_id, status);
CREATE INDEX IF NOT EXISTS idx_hr_areq_owner ON hr_asset_requests(owner_id, status);
CREATE INDEX IF NOT EXISTS idx_hr_areq_due ON hr_asset_requests(status, due_at);
CREATE INDEX IF NOT EXISTS idx_hr_atk_asset ON hr_asset_tickets(asset_id, status);
INSERT OR IGNORE INTO numbering (entity, prefix, next_number, padding) VALUES ('assets', 'AST-', 1, 5);
INSERT OR IGNORE INTO numbering (entity, prefix, next_number, padding) VALUES ('asset-requests', 'AR-', 1, 5);
INSERT OR IGNORE INTO numbering (entity, prefix, next_number, padding) VALUES ('asset-tickets', 'AT-', 1, 5);
CREATE INDEX IF NOT EXISTS idx_hr_breaks_att ON hr_breaks(attendance_id);
CREATE INDEX IF NOT EXISTS idx_hr_events_att ON hr_location_events(attendance_id, id);
CREATE INDEX IF NOT EXISTS idx_hr_photos_att ON hr_photos(attendance_id);
INSERT OR IGNORE INTO numbering (entity, prefix, next_number, padding) VALUES ('employees', 'EMP-', 1, 4);
`;

const g = globalThis as unknown as { __crmDb?: DatabaseSync };

export function getDb(): DatabaseSync {
  if (g.__crmDb) return g.__crmDb;
  if (DB_PATH !== ":memory:") fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA busy_timeout = 5000;");
  // Speed: with WAL, NORMAL sync is still safe against crashes (only a power cut can lose the last moment);
  // a 64 MB page cache and memory-mapped reads keep the whole database in memory; temp tables in memory.
  db.exec("PRAGMA synchronous = NORMAL; PRAGMA cache_size = -65536; PRAGMA mmap_size = 268435456; PRAGMA temp_store = MEMORY;");
  db.exec(SCHEMA);
  g.__crmDb = db;
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number };
  if (n === 0) tx(() => seed());
  migrate(db);
  // Start the nightly automatic backup once per server process.
  if (DB_PATH !== ":memory:") setTimeout(() => { void import("./backup").then((m) => m.startAutoBackup()).catch((e) => console.error("[backup]", e)); }, 0);
  // HRM: "tracking lost" and break-overrun alerts, checked every minute.
  if (DB_PATH !== ":memory:") setTimeout(() => { void import("./hrm-jobs").then((m) => m.startHrmJobs()).catch((e) => console.error("[hrm-jobs]", e)); }, 0);
  // Currency rates: follow the market (daily feed) unless turned off on Admin → Currencies.
  if (DB_PATH !== ":memory:") setTimeout(() => { void import("./fx-rates").then((m) => m.startFxJobs()).catch((e) => console.error("[fx]", e)); }, 0);
  return db;
}

/** Where the live database file is (backups and restore work on this file). */
export const DATABASE_FILE = DB_PATH;

/** Close the live connection (used by restore). The next query opens the file again and runs migrations. */
export function closeDb() {
  const db = g.__crmDb;
  g.__crmDb = undefined;
  if (db) try { db.close(); } catch { /* already closed */ }
}

/** Bring an existing database up to date without losing data. Safe to run on every start. */
function migrate(db: DatabaseSync) {
  const cols = (t: string) => (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);
  // HRM: check-in location, face snapshots, breaks and tracking on each attendance entry.
  const hac = cols("hr_attendance");
  for (const [c, t] of [["location_id", "TEXT"], ["check_in_at", "TEXT"], ["check_out_at", "TEXT"], ["in_lat", "REAL"], ["in_lng", "REAL"], ["in_accuracy", "REAL"],
    ["out_lat", "REAL"], ["out_lng", "REAL"], ["out_accuracy", "REAL"], ["daily_update", "TEXT"], ["break_minutes", "REAL"], ["net_hours", "REAL"],
    ["away", "INTEGER NOT NULL DEFAULT 0"], ["away_count", "INTEGER NOT NULL DEFAULT 0"], ["last_ping_at", "TEXT"], ["tracking_lost", "INTEGER NOT NULL DEFAULT 0"]]) {
    if (!hac.includes(c)) db.exec(`ALTER TABLE hr_attendance ADD COLUMN ${c} ${t}`);
  }
  // Timesheet lines: the project picked from Projects, and counts of receiving and outgoing done.
  // Project names typed before the list existed become projects (no owner yet), so old lines still match.
  const tsr = cols("hr_timesheet_rows");
  if (!tsr.includes("project_id")) {
    db.exec("ALTER TABLE hr_timesheet_rows ADD COLUMN project_id TEXT REFERENCES hr_projects(id) ON DELETE SET NULL");
    db.exec("ALTER TABLE hr_timesheet_rows ADD COLUMN receiving INTEGER");
    db.exec("ALTER TABLE hr_timesheet_rows ADD COLUMN outgoing INTEGER");
    const names = db.prepare("SELECT DISTINCT TRIM(project) AS name FROM hr_timesheet_rows WHERE TRIM(project) <> ''").all() as { name: string }[];
    const add = db.prepare("INSERT INTO hr_projects (id, name) VALUES (?, ?)");
    const link = db.prepare("UPDATE hr_timesheet_rows SET project_id = ? WHERE TRIM(project) = ?");
    for (const { name } of names) {
      const known = db.prepare("SELECT id FROM hr_projects WHERE lower(name) = lower(?)").get(name) as { id: string } | undefined;
      const id = known?.id ?? crypto.randomUUID();
      if (!known) add.run(id, name);
      link.run(id, name);
    }
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_hr_tsr_project ON hr_timesheet_rows(project_id)");
  if (!cols("hr_leave").includes("half_day")) db.exec("ALTER TABLE hr_leave ADD COLUMN half_day INTEGER NOT NULL DEFAULT 0");
  // Work from home: the home address and pin given with the request; a check-in at home points back to the request.
  const hlc = cols("hr_leave");
  for (const [c, t] of [["home_address", "TEXT"], ["home_lat", "REAL"], ["home_lng", "REAL"]]) if (!hlc.includes(c)) db.exec(`ALTER TABLE hr_leave ADD COLUMN ${c} ${t}`);
  if (!cols("hr_attendance").includes("wfh_leave_id")) db.exec("ALTER TABLE hr_attendance ADD COLUMN wfh_leave_id TEXT");
  // Check in anywhere (set by a Super Admin). The work location is kept: it still gives the person's country and holidays.
  // Training files other than web pages (slides, video, PDF…): the file itself is in data/playbooks (see playbook-files.ts).
  const pbc = cols("hr_playbooks");
  for (const [c, t] of [["kind", "TEXT NOT NULL DEFAULT 'html'"], ["mime", "TEXT"], ["stored", "TEXT"]]) if (!pbc.includes(c)) db.exec(`ALTER TABLE hr_playbooks ADD COLUMN ${c} ${t}`);
  if (!cols("hr_employees").includes("checkin_anywhere")) db.exec("ALTER TABLE hr_employees ADD COLUMN checkin_anywhere INTEGER NOT NULL DEFAULT 0");
  if (!cols("hr_attendance").includes("anywhere")) db.exec("ALTER TABLE hr_attendance ADD COLUMN anywhere INTEGER NOT NULL DEFAULT 0");
  if (!cols("hr_employees").includes("location_id")) db.exec("ALTER TABLE hr_employees ADD COLUMN location_id TEXT REFERENCES hr_locations(id) ON DELETE SET NULL");
  // Super Admins can deactivate a record (hidden from lists and pickers, kept, can be reactivated) or delete it
  // (removed, with a copy and the reason kept in deleted_records).
  for (const t of new Set(Object.values(RESOURCES).map((d) => d.table))) {
    const c = cols(t);
    if (c.length && !c.includes("deactivated_at")) db.exec(`ALTER TABLE ${t} ADD COLUMN deactivated_at TEXT`);
  }
  db.exec(`CREATE TABLE IF NOT EXISTS deleted_records (
    id TEXT PRIMARY KEY, entity TEXT NOT NULL, record_id TEXT NOT NULL, title TEXT, data TEXT NOT NULL, reason TEXT NOT NULL,
    deleted_by TEXT REFERENCES users(id) ON DELETE SET NULL, deleted_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  if (!cols("sourcing_requests").includes("supplier_id")) {
    db.exec("ALTER TABLE sourcing_requests ADD COLUMN supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL");
  }
  // Logged Outlook emails keep their original HTML so they look the same as in Outlook.
  if (!cols("activities").includes("body_html")) db.exec("ALTER TABLE activities ADD COLUMN body_html TEXT");

  // Which Microsoft permissions each person granted when connecting Outlook (asked for step by step).
  if (!cols("mailbox_connections").includes("scopes")) db.exec("ALTER TABLE mailbox_connections ADD COLUMN scopes TEXT");

  // Quotes: bill-to / ship-to addresses (snapshot on the quote), with account defaults.
  const ac = cols("accounts");
  if (!ac.includes("billing_address")) db.exec("ALTER TABLE accounts ADD COLUMN billing_address TEXT");
  if (!ac.includes("shipping_address")) db.exec("ALTER TABLE accounts ADD COLUMN shipping_address TEXT");
  const qc = cols("quotes");
  for (const c of ["bill_to", "ship_to", "bill_to_mode", "ship_to_mode"]) if (!qc.includes(c)) db.exec(`ALTER TABLE quotes ADD COLUMN ${c} TEXT`);
  // Sales order requested from a won/accepted quote; filled in by the ERP once it's connected.
  for (const c of ["so_status", "so_number", "so_requested_at", "so_requested_by", "so_message"]) if (!qc.includes(c)) db.exec(`ALTER TABLE quotes ADD COLUMN ${c} TEXT`);
  // Discount approval: a discount above the limit waits for the quote owner's manager.
  for (const c of ["discount_status", "discount_approval_id", "discount_requested_by"]) if (!qc.includes(c)) db.exec(`ALTER TABLE quotes ADD COLUMN ${c} TEXT`);
  if (!qc.includes("discount_approved_pct")) db.exec("ALTER TABLE quotes ADD COLUMN discount_approved_pct REAL");

  // Addresses: state on leads/suppliers; contacts get an (optional) address and website.
  const cc = cols("contacts");
  for (const c of ["website", "address", "state"]) if (!cc.includes(c)) db.exec(`ALTER TABLE contacts ADD COLUMN ${c} TEXT`);
  if (!cols("leads").includes("state")) db.exec("ALTER TABLE leads ADD COLUMN state TEXT");
  // Contact type (Existing customer, New lead…); zip codes on accounts and suppliers; product weight and size.
  if (!cols("contacts").includes("contact_type")) db.exec("ALTER TABLE contacts ADD COLUMN contact_type TEXT");
  if (!cols("accounts").includes("zip")) db.exec("ALTER TABLE accounts ADD COLUMN zip TEXT");
  if (!cols("suppliers").includes("zip")) db.exec("ALTER TABLE suppliers ADD COLUMN zip TEXT");
  const pc2 = cols("products");
  for (const c of ["weight_g", "length_in", "width_in", "height_in"]) if (!pc2.includes(c)) db.exec(`ALTER TABLE products ADD COLUMN ${c} REAL`);
  // Weight and dimensions in kg and cm (were grams and inches): convert once, keep the old columns untouched.
  if (!pc2.includes("weight_kg")) {
    for (const c of ["weight_kg", "length_cm", "width_cm", "height_cm"]) db.exec(`ALTER TABLE products ADD COLUMN ${c} REAL`);
    db.exec(`UPDATE products SET
      weight_kg = CASE WHEN weight_g IS NOT NULL THEN round(weight_g / 1000.0, 4) END,
      length_cm = CASE WHEN length_in IS NOT NULL THEN round(length_in * 2.54, 2) END,
      width_cm  = CASE WHEN width_in  IS NOT NULL THEN round(width_in  * 2.54, 2) END,
      height_cm = CASE WHEN height_in IS NOT NULL THEN round(height_in * 2.54, 2) END`);
  }
  // Back to grams and inches (kg / cm were used for a while): copy the current values over once.
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'migr.product_units_g_in'").get()) {
    db.exec(`UPDATE products SET
      weight_g  = CASE WHEN weight_kg IS NOT NULL THEN round(weight_kg * 1000, 2) END,
      length_in = CASE WHEN length_cm IS NOT NULL THEN round(length_cm / 2.54, 2) END,
      width_in  = CASE WHEN width_cm  IS NOT NULL THEN round(width_cm  / 2.54, 2) END,
      height_in = CASE WHEN height_cm IS NOT NULL THEN round(height_cm / 2.54, 2) END`);
    db.prepare("INSERT INTO settings (key, value) VALUES ('migr.product_units_g_in', '1')").run();
  }
  // Leave policy: the employee form used to fill in 18 paid / 10 sick days by itself. Those automatic numbers are
  // cleared once, so those people follow the company default from the Leave policy; other numbers are kept.
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'migr.leave_company_default'").get()) {
    const oldPaid = Number(process.env.DEFAULT_PAID_LEAVE) >= 0 && String(process.env.DEFAULT_PAID_LEAVE ?? "").trim() !== "" ? Number(process.env.DEFAULT_PAID_LEAVE) : 18;
    db.prepare("UPDATE hr_employees SET annual_leave_days = NULL WHERE annual_leave_days = ?").run(oldPaid);
    db.exec("UPDATE hr_employees SET sick_leave_days = NULL WHERE sick_leave_days = 10");
    db.prepare("INSERT INTO settings (key, value) VALUES ('migr.leave_company_default', '1')").run();
  }
  // One person = one user: the Employees module is gone. Copy job title and department from the old employee
  // records onto users still missing them, so the directory and organogram keep showing them.
  // Holidays by country: each holiday and each work location has a country.
  if (!cols("hr_holidays").includes("country")) db.exec("ALTER TABLE hr_holidays ADD COLUMN country TEXT");
  if (!cols("hr_locations").includes("country")) {
    db.exec("ALTER TABLE hr_locations ADD COLUMN country TEXT");
    db.exec(`UPDATE hr_locations SET country = 'India' WHERE lower(address) LIKE '%india%'`);
    db.exec(`UPDATE hr_locations SET country = 'USA' WHERE country IS NULL AND (lower(address) LIKE '%united states%' OR lower(address) LIKE '%usa%'
      OR address GLOB '*, [A-Z][A-Z] [0-9][0-9][0-9][0-9][0-9]*')`);
  }
  // 2027 USA holidays (once; skipped where a holiday for the USA or for all countries is already on that date).
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'migr.holidays_usa_2027'").get()) {
    const add = db.prepare(`INSERT INTO hr_holidays (id, name, date, type, country)
      SELECT ?, ?, ?, ?, 'USA' WHERE NOT EXISTS (SELECT 1 FROM hr_holidays WHERE date = ? AND deactivated_at IS NULL
        AND (country IS NULL OR country IN ('', 'All countries', 'USA')))`);
    for (const [date, name, type] of [
      ["2027-01-01", "New Year's Day", "Public holiday"], ["2027-05-31", "Memorial Day", "Public holiday"],
      ["2027-07-05", "Independence Day (day off)", "Public holiday"], ["2027-09-06", "Labor Day", "Public holiday"],
      ["2027-10-29", "Diwali", "Company holiday"], ["2027-11-25", "Thanksgiving Day", "Public holiday"],
      ["2027-11-26", "Black Friday", "Company holiday"], ["2027-12-24", "Christmas Eve", "Company holiday"],
      ["2027-12-25", "Christmas Day", "Public holiday"], ["2027-12-31", "New Year's Eve", "Company holiday"],
    ]) add.run(crypto.randomUUID(), name, date, type, date);
    db.prepare("INSERT INTO settings (key, value) VALUES ('migr.holidays_usa_2027', '1')").run();
  }
  // 2027 India holidays (once; skipped where a holiday for India or for all countries is already on that date).
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'migr.holidays_india_2027'").get()) {
    const add = db.prepare(`INSERT INTO hr_holidays (id, name, date, type, country)
      SELECT ?, ?, ?, ?, 'India' WHERE NOT EXISTS (SELECT 1 FROM hr_holidays WHERE date = ? AND deactivated_at IS NULL
        AND (country IS NULL OR country IN ('', 'All countries', 'India')))`);
    for (const [date, name, type] of [
      ["2027-01-01", "New Year's Day", "Public holiday"], ["2027-01-14", "Makara Sankranti", "Public holiday"],
      ["2027-01-26", "Republic Day", "Public holiday"], ["2027-03-22", "Holi", "Public holiday"],
      ["2027-03-23", "Dhuleti", "Public holiday"], ["2027-08-17", "Raksha Bandhan", "Public holiday"],
      ["2027-08-25", "Janmashtami", "Public holiday"], ["2027-10-27", "Dhanteras", "Public holiday"],
      ["2027-10-28", "Kali Chaudas", "Public holiday"], ["2027-10-29", "Deepavali", "Public holiday"],
      ["2027-10-30", "Vikram Samvat New Year", "Public holiday"], ["2027-10-31", "Bhai Dooj", "Public holiday"],
      ["2027-12-31", "New Year's Eve", "Company holiday"],
    ]) add.run(crypto.randomUUID(), name, date, type, date);
    db.prepare("INSERT INTO settings (key, value) VALUES ('migr.holidays_india_2027', '1')").run();
  }
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'migr.employee_to_user'").get()) {
    db.exec(`UPDATE users SET
      job_title = COALESCE(NULLIF(TRIM(job_title), ''), (SELECT e.job_title FROM hr_employees e WHERE e.user_id = users.id AND e.deactivated_at IS NULL AND TRIM(COALESCE(e.job_title, '')) <> '' ORDER BY e.created_at LIMIT 1)),
      department = COALESCE(NULLIF(TRIM(department), ''), (SELECT d.name FROM hr_employees e JOIN hr_departments d ON d.id = e.department_id WHERE e.user_id = users.id AND e.deactivated_at IS NULL ORDER BY e.created_at LIMIT 1))`);
    db.prepare("INSERT INTO settings (key, value) VALUES ('migr.employee_to_user', '1')").run();
  }
  // Expenses: proof of payment when a claim is reimbursed, and the employee's acknowledgement that they got it.
  {
    const ec = cols("hr_expenses");
    for (const [c, t] of [["payment_file_id", "TEXT REFERENCES hr_files(id) ON DELETE SET NULL"], ["payment_date", "TEXT"], ["payment_method", "TEXT"],
      ["payment_reference", "TEXT"], ["received_at", "TEXT"], ["receipt_issue", "TEXT"], ["receipt_issue_at", "TEXT"]] as const) {
      if (!ec.includes(c)) db.exec(`ALTER TABLE hr_expenses ADD COLUMN ${c} ${t}`);
    }
  }
  // Purchase orders made from a sales order used to copy its ship-to address (the customer's). Clear those, so the
  // purchase order delivers to our own address (filled in when printed and when the PO is next edited).
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'migr.po_no_customer_address'").get()) {
    db.exec(`UPDATE purchase_orders SET ship_to = NULL WHERE sales_order_id IS NOT NULL AND ship_to IS NOT NULL
      AND ship_to IN (SELECT so.ship_to FROM sales_orders so WHERE so.id = purchase_orders.sales_order_id
                      UNION SELECT so.bill_to FROM sales_orders so WHERE so.id = purchase_orders.sales_order_id)`);
    db.prepare("INSERT INTO settings (key, value) VALUES ('migr.po_no_customer_address', '1')").run();
  }
  // Storage / shipping temperature (Temp. requirement).
  if (!pc2.includes("temp_requirement")) db.exec("ALTER TABLE products ADD COLUMN temp_requirement TEXT");
  // Material ID: given automatically (MAT-00001…) and never repeated. Existing products get one in creation order.
  if (!pc2.includes("number")) db.exec("ALTER TABLE products ADD COLUMN number TEXT");
  if (!db.prepare("SELECT 1 FROM numbering WHERE entity = 'products'").get()) {
    db.prepare("INSERT INTO numbering (entity, prefix, next_number, padding) VALUES ('products', 'MAT-', 1, 5)").run();
  }
  const unnumbered = db.prepare("SELECT id FROM products WHERE number IS NULL OR number = '' ORDER BY created_at, rowid").all() as { id: string }[];
  if (unnumbered.length) {
    const nextMat = db.prepare("UPDATE numbering SET next_number = next_number + 1 WHERE entity = 'products' RETURNING prefix, next_number - 1 AS num, padding");
    const setMat = db.prepare("UPDATE products SET number = ? WHERE id = ?");
    for (const p of unnumbered) {
      const nb = nextMat.get() as { prefix: string; num: number; padding: number };
      setMat.run(`${nb.prefix}${String(nb.num).padStart(nb.padding, "0")}`, p.id);
    }
  }
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_products_number ON products(number) WHERE number IS NOT NULL");
  // The public product search page (drug search and quote request) sends requests here: /api/forms/quote-request.
  if (!db.prepare("SELECT 1 FROM web_forms WHERE slug = 'quote-request'").get()) {
    db.prepare(`INSERT INTO web_forms (id, name, slug, title, fields, lead_source, success_message, active)
      VALUES (?, 'Website quote requests', 'quote-request', 'Request a quote', ?, 'Website', ?, 1)`).run(
      crypto.randomUUID(), JSON.stringify(["first_name", "last_name", "email", "phone", "company", "message"]),
      "Thank you. Your quote request has been received and we will reply by email.");
  }
  if (!cols("leads").includes("website")) db.exec("ALTER TABLE leads ADD COLUMN website TEXT");
  if (!cols("suppliers").includes("state")) db.exec("ALTER TABLE suppliers ADD COLUMN state TEXT");

  // Products: unique material ID (NDC / EU MA / other), lot, expiry, HTS code, unit and remark.
  const pc = cols("products");
  for (const c of ["material_id_type", "material_id", "lot_number", "expiry", "hts_code", "uom", "remark", "dosage_form", "pack_size"]) if (!pc.includes(c)) db.exec(`ALTER TABLE products ADD COLUMN ${c} TEXT`);
  // Each user's email signature (added to emails the CRM writes), and the Outlook draft made for a quote.
  if (!cols("users").includes("email_signature")) db.exec("ALTER TABLE users ADD COLUMN email_signature TEXT");
  if (!cols("quotes").includes("email_draft_id")) db.exec("ALTER TABLE quotes ADD COLUMN email_draft_id TEXT");
  // One quote format (PDF and email): per-line pack size, market and remarks; quote payment terms, Incoterm, handling charge, note.
  const qic2 = cols("quote_items");
  for (const c of ["pack_size", "market", "remark"]) if (!qic2.includes(c)) db.exec(`ALTER TABLE quote_items ADD COLUMN ${c} TEXT`);
  const qc2 = cols("quotes");
  for (const c of ["payment_terms", "incoterm", "customer_note"]) if (!qc2.includes(c)) db.exec(`ALTER TABLE quotes ADD COLUMN ${c} TEXT`);
  if (!qc2.includes("handling_charge")) db.exec("ALTER TABLE quotes ADD COLUMN handling_charge REAL");
  if (!qc2.includes("ship_from")) db.exec("ALTER TABLE quotes ADD COLUMN ship_from TEXT");
  if (!cols("sales_orders").includes("ship_from")) db.exec("ALTER TABLE sales_orders ADD COLUMN ship_from TEXT");
  // Opportunity lines keep their own lot and expiry (NULL = use the product's).
  const dlc = cols("deal_lines");
  for (const c of ["lot_number", "expiry"]) if (!dlc.includes(c)) db.exec(`ALTER TABLE deal_lines ADD COLUMN ${c} TEXT`);
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_products_material_id ON products(material_id COLLATE NOCASE) WHERE material_id IS NOT NULL");
  // Each quote line keeps its own goods details (MFG / LOT / EXP / HTS / unit can differ per quote);
  // material ID is copied from the product. NULL = older line, falls back to the product's values.
  const qic = cols("quote_items");
  for (const c of ["material_id_type", "material_id", "manufacturer", "lot_number", "expiry", "hts_code", "uom"]) if (!qic.includes(c)) db.exec(`ALTER TABLE quote_items ADD COLUMN ${c} TEXT`);

  // Sourcing: the expiry the customer needs, and the supplier inquiry drafted in Outlook.
  const sc = cols("sourcing_requests");
  for (const c of ["required_expiry", "inquiry_drafted_at", "inquiry_draft_link", "inquiry_draft_id"]) if (!sc.includes(c)) db.exec(`ALTER TABLE sourcing_requests ADD COLUMN ${c} TEXT`);

  // Organogram: who reports to whom.
  const uc = cols("users");
  if (!uc.includes("manager_id")) db.exec("ALTER TABLE users ADD COLUMN manager_id TEXT REFERENCES users(id) ON DELETE SET NULL");
  if (!uc.includes("job_title")) db.exec("ALTER TABLE users ADD COLUMN job_title TEXT");
  if (!uc.includes("department")) db.exec("ALTER TABLE users ADD COLUMN department TEXT");
  if (!uc.includes("manager_id")) {
    // First run: executives report to the first sales manager, managers to the first management user (or admin).
    const first = (role: string) => (db.prepare("SELECT id FROM users WHERE role = ? AND active = 1 ORDER BY created_at LIMIT 1").get(role) as { id: string } | undefined)?.id;
    const sm = first("SALES_MANAGER"), top = first("MANAGEMENT") ?? first("SUPER_ADMIN");
    if (sm) db.prepare("UPDATE users SET manager_id = ? WHERE role = 'SALES_EXECUTIVE'").run(sm);
    if (top) db.prepare("UPDATE users SET manager_id = ? WHERE role = 'SALES_MANAGER'").run(top);
    const titles: Record<string, [string, string]> = {
      SUPER_ADMIN: ["CRM Administrator", "IT"], MANAGEMENT: ["Managing Director", "Management"],
      SALES_MANAGER: ["Sales Manager", "Sales"], SALES_EXECUTIVE: ["Sales Executive", "Sales"],
    };
    for (const [r, [t, d]] of Object.entries(titles)) db.prepare("UPDATE users SET job_title = ?, department = ? WHERE role = ?").run(t, d, r);
  }

  // Access roles: editable roles with permissions and per-module access.
  db.exec(`CREATE TABLE IF NOT EXISTS roles (
    key TEXT PRIMARY KEY, label TEXT NOT NULL, description TEXT,
    permissions TEXT NOT NULL DEFAULT '[]', modules TEXT NOT NULL DEFAULT '{}',
    is_system INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  for (const [key, perms] of Object.entries(ROLE_PERMISSIONS)) {
    db.prepare("INSERT OR IGNORE INTO roles (key, label, permissions, modules, is_system) VALUES (?, ?, ?, '{}', 1)")
      .run(key, ROLE_LABELS[key as keyof typeof ROLE_LABELS], JSON.stringify(perms === "*" ? "*" : perms));
  }

  // Every edit is logged for the editor's manager, who can accept or revoke it.
  db.exec(`CREATE TABLE IF NOT EXISTS change_reviews (
    id TEXT PRIMARY KEY, entity TEXT NOT NULL, record_id TEXT NOT NULL, record_title TEXT,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL, changes TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending', reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TEXT, note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE INDEX IF NOT EXISTS idx_change_reviews_status ON change_reviews(status, created_at);`);

  // Dropdown options people add with "+ Add new option…".
  db.exec(`CREATE TABLE IF NOT EXISTS picklist_values (
    resource TEXT NOT NULL, field TEXT NOT NULL, value TEXT NOT NULL, created_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (resource, field, value))`);
  for (const [entity, prefix] of [["sales_orders", "SO-"], ["purchase_orders", "PO-"]]) {
    if (!db.prepare("SELECT 1 FROM numbering WHERE entity = ?").get(entity)) {
      db.prepare("INSERT INTO numbering (entity, prefix, next_number, padding) VALUES (?, ?, 1, 5)").run(entity, prefix);
    }
  }
  if (!db.prepare("SELECT 1 FROM numbering WHERE entity = 'tickets'").get()) {
    db.prepare("INSERT INTO numbering (entity, prefix, next_number, padding) VALUES ('tickets', 'TKT-', 1, 5)").run();
  }
  if (!db.prepare("SELECT 1 FROM numbering WHERE entity = 'suppliers'").get()) {
    db.prepare("INSERT INTO numbering (entity, prefix, next_number, padding) VALUES ('suppliers', 'SUP-', 1, 5)").run();
  }
  // First run: build the supplier list from supplier-type accounts and names already used on sourcing requests.
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM suppliers").get() as { n: number };
  if (n === 0) {
    const seen = new Set<string>();
    const rows = db.prepare(
      `SELECT name, industry, email, phone, website, city, country FROM accounts WHERE type = 'Supplier'
       UNION ALL SELECT DISTINCT supplier, NULL, NULL, NULL, NULL, NULL, NULL FROM sourcing_requests WHERE supplier IS NOT NULL AND supplier <> ''`,
    ).all() as Record<string, string | null>[];
    const next = db.prepare("UPDATE numbering SET next_number = next_number + 1 WHERE entity = 'suppliers' RETURNING prefix, next_number - 1 AS num, padding");
    const ins = db.prepare(
      `INSERT INTO suppliers (id, number, name, category, status, email, phone, website, city, country)
       VALUES (?, ?, ?, ?, 'Approved', ?, ?, ?, ?, ?)`,
    );
    for (const r of rows) {
      const key = String(r.name).trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const nb = next.get() as { prefix: string; num: number; padding: number };
      const category = r.industry === "Distributor" ? "Distributor" : r.industry === "Manufacturing" ? "Manufacturer" : null;
      ins.run(crypto.randomUUID(), `${nb.prefix}${String(nb.num).padStart(nb.padding, "0")}`, String(r.name).trim(), category,
        r.email, r.phone, r.website, r.city, r.country);
    }
  }
  db.exec(`UPDATE sourcing_requests SET supplier_id = (SELECT s.id FROM suppliers s WHERE lower(s.name) = lower(sourcing_requests.supplier))
           WHERE supplier_id IS NULL`);

  // Who created each assigned record, so people see records assigned to them *and* by them.
  // Existing rows are filled in from the audit trail's "create" entries.
  for (const [table, entity] of Object.entries(CREATED_BY_TABLES)) {
    if (cols(table).includes("created_by")) continue;
    db.exec(`ALTER TABLE ${table} ADD COLUMN created_by TEXT REFERENCES users(id) ON DELETE SET NULL`);
    db.prepare(`UPDATE ${table} SET created_by = (SELECT a.user_id FROM audit_log a WHERE a.entity = ? AND a.entity_id = ${table}.id AND a.action = 'create' ORDER BY a.id LIMIT 1)`).run(entity);
  }

  // Tasks have a type, so general tasks (not linked to any record) are easy to add and find.
  if (!cols("tasks").includes("category")) {
    db.exec("ALTER TABLE tasks ADD COLUMN category TEXT");
    db.exec("UPDATE tasks SET category = CASE WHEN related_id IS NULL THEN 'General' ELSE 'Follow-up' END");
  }

  // The Method365 system account (the seeded administrator) is masked: hidden from the Organogram,
  // user lists and pickers, and shown as "System" in the audit trail.
  if (!cols("users").includes("is_system")) {
    db.exec("ALTER TABLE users ADD COLUMN is_system INTEGER NOT NULL DEFAULT 0");
    db.exec(`UPDATE users SET is_system = 1 WHERE lower(email) = '${SYSTEM_ADMIN_EMAIL}'`);
    db.exec(`UPDATE users SET manager_id = NULL WHERE manager_id IN (SELECT id FROM users WHERE is_system = 1)`);
  }
  // A Super Admin can leave a person off the Organogram chart (e.g. an IT or admin account).
  if (!cols("users").includes("org_hidden")) db.exec("ALTER TABLE users ADD COLUMN org_hidden INTEGER NOT NULL DEFAULT 0");

  // Record visibility (one time): only Super Admins see every record. Everyone else sees records assigned
  // to them or created by them, and managers also see their team's (Organogram). The "See every record"
  // permission stays available on Access roles for a Super Admin to grant on purpose.
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'migr.visibility_v2'").get()) {
    for (const r of db.prepare("SELECT key, permissions FROM roles WHERE key <> 'SUPER_ADMIN'").all() as { key: string; permissions: string }[]) {
      let p: unknown;
      try { p = JSON.parse(r.permissions); } catch { continue; }
      if (Array.isArray(p) && p.includes("records.read.all")) {
        db.prepare("UPDATE roles SET permissions = ? WHERE key = ?").run(JSON.stringify(p.filter((x) => x !== "records.read.all")), r.key);
      }
    }
    db.exec("INSERT INTO settings (key, value) VALUES ('migr.visibility_v2', datetime('now'))");
  }

  // Audit trail: who (and their role), the employee the record is about, success or failure, and the device.
  { const ac = cols("audit_log");
    for (const c of ["role", "subject_id", "result", "error", "user_agent"]) if (!ac.includes(c)) db.exec(`ALTER TABLE audit_log ADD COLUMN ${c} TEXT`);
    db.exec("CREATE INDEX IF NOT EXISTS idx_audit_subject ON audit_log(subject_id, created_at)"); }

  // Audit trail is append-only: the database itself refuses to change or delete entries.
  // Edit-review rows may only get their decision (status, reviewer, note) filled in.
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS audit_log_no_update BEFORE UPDATE ON audit_log
      BEGIN SELECT RAISE(ABORT, 'The audit trail cannot be changed.'); END;
    CREATE TRIGGER IF NOT EXISTS audit_log_no_delete BEFORE DELETE ON audit_log
      BEGIN SELECT RAISE(ABORT, 'The audit trail cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS change_reviews_no_delete BEFORE DELETE ON change_reviews
      BEGIN SELECT RAISE(ABORT, 'The audit trail cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS change_reviews_keep_values BEFORE UPDATE OF entity, record_id, changes, created_at ON change_reviews
      BEGIN SELECT RAISE(ABORT, 'Recorded changes cannot be altered.'); END;
    CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity, entity_id);
    CREATE INDEX IF NOT EXISTS idx_change_reviews_record ON change_reviews(entity, record_id);`);

  // ERP sign-in handoff: one-time codes (stored as a hash, 60 seconds, single use) that the ERP exchanges for its own session.
  db.exec(`
    CREATE TABLE IF NOT EXISTS erp_handoff_codes (
      code_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      crm_session_hash TEXT NOT NULL,
      state TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_erp_handoff_expires ON erp_handoff_codes(expires_at);`);

  // Last: stamp the schema version the ERP checks before it starts.
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
}

export type Row = Record<string, unknown>;
export type Params = SQLInputValue[];

// node:sqlite returns null-prototype rows; copy them into plain objects so they can be
// passed to Client Components and used like any other object.
/**
 * Prepared statements are kept and reused (per connection), so a query that runs on every page is compiled once,
 * not on every request. Capped, since some SQL is built per request.
 */
const stmts = new WeakMap<DatabaseSync, Map<string, ReturnType<DatabaseSync["prepare"]>>>();
function prep(sql: string) {
  const db = getDb();
  let m = stmts.get(db);
  if (!m) { m = new Map(); stmts.set(db, m); }
  let st = m.get(sql);
  if (!st) {
    if (m.size >= 1000) m.clear();
    st = db.prepare(sql);
    m.set(sql, st);
  }
  return st;
}

export function all<T = Row>(sql: string, ...params: Params): T[] {
  return prep(sql).all(...params).map((r) => ({ ...r })) as T[];
}
export function get<T = Row>(sql: string, ...params: Params): T | undefined {
  const r = prep(sql).get(...params);
  return r ? ({ ...r } as T) : undefined;
}
export function run(sql: string, ...params: Params) {
  return prep(sql).run(...params);
}

let depth = 0;
export function tx<T>(fn: () => T): T {
  const db = g.__crmDb ?? getDb();
  if (depth > 0) return fn();
  db.exec("BEGIN IMMEDIATE");
  depth++;
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  } finally {
    depth--;
  }
}

export function newId() {
  return crypto.randomUUID();
}
export function now() {
  return new Date().toISOString().slice(0, 19).replace("T", " ");
}
