/**
 * Seed script — realistic demo data for 67 Sunbird Avenue.
 *
 *   npx tsx prisma/seed.ts      (or: npm run db:seed)
 *
 * Creates:
 *   • 1 owner account  (owner@example.com / Password123!)
 *   • 4 tenants across 4 units + 1 vacant unit
 *       – 2 tenants overdue with multi-month ledger histories
 *       – 1 tenant partially paid (balance due, not yet overdue)
 *       – 1 tenant fully paid up
 *   • 4 tickets (2 repairs, 2 complaints across Open / In Progress / Resolved)
 *   • 1 simulated reminder email in the email log
 *
 * All dates are relative to the day the seed runs, so the demo always looks current.
 */
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";
import bcrypt from "bcryptjs";
import { addMonths, dateOnly, daysInMonth, periodDueDate, tzParts } from "../src/lib/time";
import { round2 } from "../src/lib/format";
import { rentChargeDescription } from "../src/lib/ledger";

try {
  process.loadEnvFile(path.join(process.cwd(), ".env"));
} catch {
  /* .env optional */
}

function dbUrl(): string {
  const raw = (process.env.DATABASE_URL ?? "file:./dev.db").trim();
  if (!raw.startsWith("file:")) return raw;
  const rel = raw.slice("file:".length);
  return `file:${path.isAbsolute(rel) ? rel : path.join(process.cwd(), "prisma", rel)}`;
}

const adapter = new PrismaLibSQL({ url: dbUrl() });
const prisma = new PrismaClient({ adapter });

const PASSWORD = "Password123!";
const PROPERTY = "67 Sunbird Avenue";
const now = new Date();
const today = tzParts(now);

/** Calendar month at an offset from the current month (0 = this month, -1 = last month). */
function monthOffset(offset: number): { year: number; month: number; key: string } {
  const m = addMonths(today.year, today.month, offset);
  return { ...m, key: `${m.year}-${String(m.month).padStart(2, "0")}` };
}

/** Day-of-month date-only value, clamped to the month length and never after today. */
function dayIn(offset: number, day: number, clampToToday = false): Date {
  const m = monthOffset(offset);
  let d = Math.max(1, Math.min(day, daysInMonth(m.year, m.month)));
  if (clampToToday && offset === 0) d = Math.min(d, today.day);
  return dateOnly(m.year, m.month, d);
}

function stamp(date: Date, seq: string): string {
  const p = tzParts(date);
  return `${p.year}${String(p.month).padStart(2, "0")}${String(p.day).padStart(2, "0")}-${seq}`;
}

type PaymentSeed = { offset: number; amount: number; day: number; method: string; note?: string; seq: string };

async function main() {
  console.log("🌱  Seeding 67 Sunbird Avenue demo data…\n");

  /* ── Clean slate ─────────────────────────────────────────────────── */
  await prisma.emailLog.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.ledgerTransaction.deleteMany();
  await prisma.lease.deleteMany();
  await prisma.unit.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  /* ── Owner ───────────────────────────────────────────────────────── */
  const owner = await prisma.user.create({
    data: {
      fullName: "Naledi Khumalo",
      email: "owner@example.com",
      phone: "+27 82 555 0100",
      passwordHash,
      role: "OWNER",
    },
  });

  /* ── Units ───────────────────────────────────────────────────────── */
  const unitSpecs = [
    { unitNumber: "1A", monthlyRent: 8500 },
    { unitNumber: "2B", monthlyRent: 9200 },
    { unitNumber: "3C", monthlyRent: 7800 },
    { unitNumber: "4D", monthlyRent: 10500 },
    { unitNumber: "5E", monthlyRent: 8900 }, // stays vacant → 80% occupancy
  ];
  const units = new Map<string, { id: string; unitNumber: string; monthlyRent: number }>();
  for (const spec of unitSpecs) {
    const unit = await prisma.unit.create({
      data: {
        propertyName: PROPERTY,
        unitNumber: spec.unitNumber,
        monthlyRent: spec.monthlyRent,
        status: "VACANT",
      },
      select: { id: true, unitNumber: true, monthlyRent: true },
    });
    units.set(spec.unitNumber, unit);
  }

  /* ── Tenants, leases and ledger histories ────────────────────────── */

  type TenantSpec = {
    fullName: string;
    email: string;
    phone: string;
    unitNumber: string;
    monthlyRent: number;
    billingDay: number;
    /** Month offset when the lease started (negative = months ago). */
    leaseStartOffset: number;
    leaseMonths: number;
    /** Rent charge month offsets to post (relative to current month). */
    chargeOffsets: number[];
    payments: PaymentSeed[];
  };

  const tenantSpecs: TenantSpec[] = [
    {
      // ── Overdue #1: 3 rent periods behind, 21,500 outstanding ──
      fullName: "Thandiwe Mokoena",
      email: "thandiwe.mokoena@example.com",
      phone: "+27 83 555 0111",
      unitNumber: "1A",
      monthlyRent: 8500,
      billingDay: 1,
      leaseStartOffset: -7,
      leaseMonths: 16,
      chargeOffsets: [-7, -6, -5, -4, -3, -2, -1, 0],
      payments: [
        { offset: -7, amount: 8500, day: 2, method: "Debit Order", seq: "DO01" },
        { offset: -6, amount: 8500, day: 2, method: "Debit Order", seq: "DO02" },
        { offset: -5, amount: 8500, day: 2, method: "Debit Order", seq: "DO03" },
        { offset: -4, amount: 8500, day: 2, method: "Debit Order", seq: "DO04" },
        { offset: -3, amount: 8500, day: 3, method: "Instant EFT / SnapScan", note: "Paid via SnapScan", seq: "SN05" },
        { offset: -2, amount: 4000, day: 8, method: "Bank Transfer (EFT)", note: "Part payment — balance to follow", seq: "EFT06" },
      ],
    },
    {
      // ── Overdue #2: 2 rent periods behind, 18,400 outstanding ──
      fullName: "Sipho Dlamini",
      email: "sipho.dlamini@example.com",
      phone: "+27 84 555 0122",
      unitNumber: "2B",
      monthlyRent: 9200,
      billingDay: 5,
      leaseStartOffset: -5,
      leaseMonths: 18,
      chargeOffsets: [-5, -4, -3, -2, -1, 0],
      payments: [
        { offset: -5, amount: 9200, day: 5, method: "Debit Order", seq: "DO11" },
        { offset: -4, amount: 9200, day: 4, method: "Debit Order", seq: "DO12" },
        { offset: -3, amount: 9200, day: 6, method: "Bank Transfer (EFT)", seq: "EFT13" },
        { offset: -2, amount: 9200, day: 5, method: "Debit Order", seq: "DO14" },
      ],
    },
    {
      // ── Partially paid: current month's rent (due on the 25th) part-paid ──
      fullName: "Lerato Nkosi",
      email: "lerato.nkosi@example.com",
      phone: "+27 82 555 0133",
      unitNumber: "3C",
      monthlyRent: 7800,
      billingDay: 25,
      leaseStartOffset: -4,
      leaseMonths: 12,
      chargeOffsets: [-4, -3, -2, -1, 0],
      payments: [
        { offset: -4, amount: 7800, day: 24, method: "Bank Transfer (EFT)", seq: "EFT21" },
        { offset: -3, amount: 7800, day: 25, method: "Bank Transfer (EFT)", seq: "EFT22" },
        { offset: -2, amount: 7800, day: 23, method: "Bank Transfer (EFT)", seq: "EFT23" },
        { offset: -1, amount: 7800, day: 25, method: "Bank Transfer (EFT)", seq: "EFT24" },
        { offset: 0, amount: 4500, day: 10, method: "Instant EFT / SnapScan", note: "Part payment — remainder due by the 25th", seq: "SN25" },
      ],
    },
    {
      // ── Fully paid up ──
      fullName: "Kagiso Motaung",
      email: "kagiso.motaung@example.com",
      phone: "+27 71 555 0144",
      unitNumber: "4D",
      monthlyRent: 10500,
      billingDay: 3,
      leaseStartOffset: -6,
      leaseMonths: 24,
      chargeOffsets: [-6, -5, -4, -3, -2, -1, 0],
      payments: [
        { offset: -6, amount: 10500, day: 3, method: "Debit Order", seq: "DO31" },
        { offset: -5, amount: 10500, day: 2, method: "Debit Order", seq: "DO32" },
        { offset: -4, amount: 10500, day: 3, method: "Debit Order", seq: "DO33" },
        { offset: -3, amount: 10500, day: 1, method: "Debit Order", seq: "DO34" },
        { offset: -2, amount: 10500, day: 3, method: "Debit Order", seq: "DO35" },
        { offset: -1, amount: 10500, day: 2, method: "Debit Order", seq: "DO36" },
        { offset: 0, amount: 10500, day: 2, method: "Debit Order", seq: "DO37" },
      ],
    },
  ];

  const tenants = new Map<string, { id: string; fullName: string; email: string; unitNumber: string }>();
  const leases = new Map<string, { id: string; tenantId: string; unitId: string }>();

  for (const spec of tenantSpecs) {
    const unit = units.get(spec.unitNumber)!;
    const tenant = await prisma.user.create({
      data: {
        fullName: spec.fullName,
        email: spec.email,
        phone: spec.phone,
        passwordHash,
        role: "TENANT",
        createdAt: dayIn(spec.leaseStartOffset, 15),
      },
      select: { id: true, fullName: true, email: true },
    });

    const start = monthOffset(spec.leaseStartOffset);
    const leaseStart = dateOnly(start.year, start.month, 1);
    const endMonth = addMonths(start.year, start.month, spec.leaseMonths);
    const leaseEnd = dateOnly(endMonth.year, endMonth.month, Math.min(daysInMonth(endMonth.year, endMonth.month), 28));

    const lease = await prisma.lease.create({
      data: {
        tenantId: tenant.id,
        unitId: unit.id,
        startDate: leaseStart,
        endDate: leaseEnd,
        monthlyRent: spec.monthlyRent,
        billingDay: spec.billingDay,
        isActive: true,
        transactions: {
          create: [
            ...spec.chargeOffsets.map((offset) => {
              const m = monthOffset(offset);
              return {
                date: periodDueDate(m.key, spec.billingDay),
                type: "RENT_CHARGE",
                description: rentChargeDescription(m.key, spec.billingDay, spec.unitNumber),
                amount: round2(spec.monthlyRent),
                reference: `RENT-${m.key}`,
              };
            }),
            ...spec.payments.map((p) => {
              const payDate = dayIn(p.offset, p.day, true);
              return {
                date: payDate,
                type: "PAYMENT",
                description: `${p.method} — ${p.note ?? "rent payment"}`,
                amount: -round2(p.amount),
                reference: `PAY-${stamp(payDate, p.seq)}`,
              };
            }),
          ],
        },
      },
      select: { id: true, tenantId: true, unitId: true },
    });

    await prisma.unit.update({ where: { id: unit.id }, data: { status: "OCCUPIED" } });

    tenants.set(spec.unitNumber, { id: tenant.id, fullName: tenant.fullName, email: tenant.email, unitNumber: spec.unitNumber });
    leases.set(spec.unitNumber, lease);
  }

  /* ── Tickets: 2 repairs + 2 complaints across statuses ───────────── */
  const t1a = tenants.get("1A")!;
  const t2b = tenants.get("2B")!;
  const t3c = tenants.get("3C")!;
  const t4d = tenants.get("4D")!;
  const u1a = units.get("1A")!;
  const u2b = units.get("2B")!;
  const u3c = units.get("3C")!;
  const u4d = units.get("4D")!;

  await prisma.ticket.createMany({
    data: [
      {
        tenantId: t1a.id,
        unitId: u1a.id,
        type: "REPAIR",
        category: "PLUMBING",
        priority: "HIGH",
        title: "Kitchen tap leaking under the sink",
        description:
          "The cold-water tap in the kitchen has been dripping for about a week, and this morning I noticed water pooling inside the cupboard under the sink. I've placed a bucket underneath but the leak is getting worse. Could someone please come and take a look?",
        status: "OPEN",
        createdAt: new Date(now.getTime() - 2 * 86_400_000),
      },
      {
        tenantId: t2b.id,
        unitId: u2b.id,
        type: "REPAIR",
        category: "ELECTRICAL",
        priority: "URGENT",
        title: "Geyser trips the main breaker",
        description:
          "Every time the geyser switches on, the main breaker trips and the whole flat loses power — this has happened three times since Sunday. I've reset the breaker each time but it's not safe to keep doing that. No hot water when it trips.",
        status: "IN_PROGRESS",
        ownerResponse:
          "Thanks for reporting this, Sipho. A licensed electrician has been booked for Thursday between 09:00 and 11:00 to inspect the geyser element and breaker. Please make sure someone is home to let him in.",
        createdAt: new Date(now.getTime() - 3 * 86_400_000),
        updatedAt: new Date(now.getTime() - 1 * 86_400_000),
      },
      {
        tenantId: t3c.id,
        unitId: u3c.id,
        type: "COMPLAINT",
        category: "NOISE_CONDUCT",
        priority: "MEDIUM",
        title: "Loud music from the flat above after 22:00",
        description:
          "For the past two weekends there has been very loud music and shouting from the unit upstairs until well after midnight. It's making it impossible to sleep. Could residents please be reminded of the house rules about noise after 22:00?",
        status: "RESOLVED",
        ownerResponse:
          "We spoke to the tenant upstairs and reminded them of the house rules regarding noise after 22:00. We've also asked them to keep guests indoors after dark. Please let us know if it happens again — we'll escalate it formally.",
        createdAt: new Date(now.getTime() - 12 * 86_400_000),
        updatedAt: new Date(now.getTime() - 8 * 86_400_000),
      },
      {
        tenantId: t4d.id,
        unitId: u4d.id,
        type: "COMPLAINT",
        category: "OTHER",
        priority: "LOW",
        title: "Visitor parking bay constantly occupied by a non-resident",
        description:
          "A silver sedan that doesn't belong to any resident has been parked in the visitor bay outside Unit 4D for most of the past two weeks. It makes it difficult for my guests and deliveries to park. Is it possible to have it checked or the bay marked more clearly?",
        status: "OPEN",
        createdAt: new Date(now.getTime() - 5 * 86_400_000),
      },
    ],
  });

  /* ── Email log: one simulated reminder from a week ago ───────────── */
  const reminderSentAt = new Date(now.getTime() - 7 * 86_400_000);
  await prisma.emailLog.create({
    data: {
      tenantId: t1a.id,
      recipientEmail: t1a.email,
      subject: `Rent payment reminder — Unit ${t1a.unitNumber}`,
      body: `Hi ${t1a.fullName.split(" ")[0]},\n\nHope you are well. Our records show an outstanding balance on your account for Unit ${t1a.unitNumber}. Please arrange payment at your earliest convenience, or reply with your proof of payment if you have already paid.\n\nKind regards,\nSunbird Property Management\n67 Sunbird Avenue, Johannesburg`,
      status: "SIMULATED",
      sentAt: reminderSentAt,
    },
  });

  /* ── Summary ─────────────────────────────────────────────────────── */
  const count = await prisma.ledgerTransaction.count();
  console.log("✅  Seed complete.\n");
  console.log("   Demo accounts (password for all: Password123!)");
  console.log("   ─────────────────────────────────────────────");
  console.log(`   Owner   ${owner.email.padEnd(32)} Naledi Khumalo`);
  for (const spec of tenantSpecs) {
    console.log(`   Tenant  ${spec.email.padEnd(32)} ${spec.fullName} · Unit ${spec.unitNumber}`);
  }
  console.log(`\n   ${tenantSpecs.length} tenants · ${unitSpecs.length} units (1 vacant) · 4 tickets · ${count} ledger entries\n`);
}

main()
  .catch((error) => {
    console.error("❌ Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
