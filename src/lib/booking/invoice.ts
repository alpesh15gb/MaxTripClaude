import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

const KEY = "invoice";

class HasNumber extends Error {
  constructor(public invoiceNo: string) {
    super("already numbered");
  }
}

/** The highest number used before the counter existed. */
async function startingPoint() {
  const rows = await db.booking.findMany({ where: { invoiceNo: { not: null } }, select: { invoiceNo: true } });
  return rows.reduce((max, r) => Math.max(max, Number(r.invoiceNo!.split("/").at(-1)) || 0), rows.length);
}

/**
 * Gives a booking its invoice number, once. The number comes from a counter row that is locked until
 * the booking has it, so two bookings can never share a number and none is skipped.
 */
export async function ensureInvoiceNo(bookingId: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    try {
      if (!(await db.counter.findUnique({ where: { key: KEY } }))) await db.counter.create({ data: { key: KEY, value: await startingPoint() } });
      return await db.$transaction(async (tx) => {
        const { value } = await tx.counter.update({ where: { key: KEY }, data: { value: { increment: 1 } } });
        const b = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, select: { invoiceNo: true } });
        if (b.invoiceNo) throw new HasNumber(b.invoiceNo); // undoes the increment
        const d = new Date();
        const fy = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
        const invoiceNo = `MTI/${fy}-${String(fy + 1).slice(2)}/${String(value).padStart(6, "0")}`;
        await tx.booking.update({ where: { id: bookingId }, data: { invoiceNo } });
        return invoiceNo;
      });
    } catch (e) {
      if (e instanceof HasNumber) return e.invoiceNo;
      // Two first invoices at the same moment both tried to create the counter.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && attempt < 3) continue;
      throw e;
    }
  }
}
