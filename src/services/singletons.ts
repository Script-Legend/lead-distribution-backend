import { prisma } from "../prisma";
import { HttpError } from "../middleware/error";

/**
 * Create the ONE form. App-level guard (count) plus the DB-level `onlyOne`
 * unique column catch races. Returns the created form.
 */
export async function createForm(name: string, slug: string) {
  const existing = await prisma.form.findFirst();
  if (existing) {
    throw new HttpError(409, "A form already exists. Only one form is allowed.");
  }
  try {
    return await prisma.form.create({ data: { name, slug } });
  } catch (err: any) {
    // Unique violation on slug or onlyOne.
    if (err?.code === "P2002") {
      const target = String(err?.meta?.target || "");
      if (target.includes("slug")) throw new HttpError(409, "That slug is already taken.");
      throw new HttpError(409, "A form already exists. Only one form is allowed.");
    }
    throw err;
  }
}

export async function getForm() {
  return prisma.form.findFirst();
}

/**
 * Create the ONE distribution, auto-linked to the existing form.
 * Required message when no form exists: "Oops, please create a form first."
 */
export async function createDistribution(brokerIds: number[]) {
  const form = await prisma.form.findFirst();
  if (!form) {
    throw new HttpError(400, "Oops, please create a form first.");
  }

  const existing = await prisma.distribution.findFirst();
  if (existing) {
    throw new HttpError(409, "A distribution already exists. Only one is allowed.");
  }

  // Validate the selected brokers all exist before creating (clean 400 instead
  // of a raw foreign-key 500).
  const uniqueIds = Array.from(new Set(brokerIds));
  if (uniqueIds.length > 0) {
    const found = await prisma.broker.count({ where: { id: { in: uniqueIds } } });
    if (found !== uniqueIds.length) {
      throw new HttpError(400, "One or more selected brokers do not exist.");
    }
  }

  try {
    return await prisma.distribution.create({
      data: {
        formId: form.id,
        brokers: {
          create: brokerIds.map((brokerId) => ({ brokerId })),
        },
      },
      include: { brokers: true },
    });
  } catch (err: any) {
    if (err?.code === "P2002") {
      throw new HttpError(409, "A distribution already exists. Only one is allowed.");
    }
    throw err;
  }
}

export async function getDistribution() {
  return prisma.distribution.findFirst({
    include: {
      form: true,
      brokers: { include: { broker: true }, orderBy: { id: "asc" } },
    },
  });
}
