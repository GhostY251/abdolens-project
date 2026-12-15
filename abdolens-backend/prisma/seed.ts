import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { Role } from "../generated/prisma/enums.js";
import { hashPassword } from "../src/lib/password.js";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to create demo accounts in production.");
  process.exit(1);
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is missing. Check your .env file.");
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const PASSWORD = process.env.SEED_PASSWORD ?? "Abdolens#2026";

const accounts = [
  { staffCode: "N-1001", fullName: "Sarah Jenkins", role: Role.NURSE, isActive: true },
  { staffCode: "L-2001", fullName: "Omar Ben Salah", role: Role.LAB, isActive: true },
  { staffCode: "R-3001", fullName: "Dr. Elena Vance", role: Role.RADIOLOGY, isActive: true },
  { staffCode: "D-4001", fullName: "Dr. Amira Khelifi", role: Role.DOCTOR, isActive: true },
  { staffCode: "D-4002", fullName: "Dr. Karim Haddad", role: Role.DOCTOR, isActive: true },
  { staffCode: "N-9999", fullName: "Inactive Demo", role: Role.NURSE, isActive: false },
];

async function main() {
  for (const account of accounts) {
    const passwordHash = await hashPassword(PASSWORD);

    await prisma.staff.upsert({
      where: { staffCode: account.staffCode },
      // Also signs everybody out: stuck with "already signed in" during development? Run the seed again.
      update: { ...account, passwordHash, activeSessionJti: null, activeSessionExpiresAt: null, lastSeenAt: null },
      create: { ...account, passwordHash },
    });
  }

  // The emergency room's beds (the lab puts patients in them). Existing bays are left as they are.
  for (let number = 1; number <= 12; number += 1) {
    const code = `Bay ${String(number).padStart(2, "0")}`;
    await prisma.bay.upsert({ where: { code }, update: {}, create: { code, pod: number <= 6 ? "Pod A" : "Pod B" } });
  }

  console.log("Demo accounts ready:");
  for (const a of accounts) {
    console.log(`  ${a.staffCode}  ${a.role.padEnd(9)}  ${a.fullName}${a.isActive ? "" : "  (deactivated)"}`);
  }
  console.log(`Password for all of them: ${PASSWORD}`);
  console.log("12 bays ready (Bay 01 - Bay 12).");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });