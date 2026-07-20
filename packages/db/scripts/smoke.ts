import { prisma } from "../src/index";
import { BETA_LIMITS } from "@stepwise/protocol";

const n = await prisma.user.count();
console.log("user_count", n);
console.log("maxProjectsPerUser", BETA_LIMITS.maxProjectsPerUser);

const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
  SELECT tablename FROM pg_tables
  WHERE schemaname = 'public'
  ORDER BY tablename
`;
console.log(
  "tables",
  tables.map((t) => t.tablename).join(", "),
);

await prisma.$disconnect();
