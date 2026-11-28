import { prisma } from "../config/database.js";
import { hashPassword } from "../auth/password.js";

export async function listUsers(filters: {
  search?: string;
  role?: string;
  active?: boolean;
  page: number;
  pageSize: number;
}) {
  const where = {
    ...(filters.search
      ? {
          OR: [
            { fullName: { contains: filters.search, mode: "insensitive" as const } },
            { email: { contains: filters.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(filters.role ? { role: filters.role as never } : {}),
    ...(filters.active !== undefined ? { isActive: filters.active } : {}),
  };
  const [totalItems, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: { id: true, fullName: true, email: true, role: true, isActive: true, createdAt: true, updatedAt: true },
      orderBy: [{ fullName: "asc" }, { id: "asc" }],
      skip: (filters.page - 1) * filters.pageSize,
      take: filters.pageSize,
    }),
  ]);
  return {
    data: users.map((user) => ({ ...user, createdAt: user.createdAt.toISOString(), updatedAt: user.updatedAt.toISOString() })),
    pagination: { page: filters.page, pageSize: filters.pageSize, totalItems, totalPages: Math.ceil(totalItems / filters.pageSize) },
  };
}

export async function getUser(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, fullName: true, email: true, role: true, isActive: true, createdAt: true, updatedAt: true },
  });
}

export async function createUser(input: {
  fullName: string;
  email: string;
  password: string;
  role: "ADMIN" | "SENIOR_OFFICER" | "AUDITOR" | "REVIEWER" | "READ_ONLY";
}) {
  const existing = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
  if (existing) throw new Error("Duplicate email");
  const passwordHash = await hashPassword(input.password);
  return prisma.user.create({
    data: {
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      passwordHash,
      role: input.role,
      isActive: true,
    },
    select: { id: true, fullName: true, email: true, role: true, isActive: true, createdAt: true, updatedAt: true },
  });
}

export async function updateUser(
  userId: string,
  input: {
    fullName?: string;
    role?: "ADMIN" | "SENIOR_OFFICER" | "AUDITOR" | "REVIEWER" | "READ_ONLY";
    isActive?: boolean;
    password?: string;
  },
  actingUserId: string,
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });
  if (!user) throw new Error("User not found");
  if (userId === actingUserId && input.role && input.role !== user.role) {
    throw new Error("Self role change is not permitted");
  }
  if (userId === actingUserId && input.isActive === false) {
    throw new Error("Self deactivation is not permitted");
  }
  if (input.role !== undefined || input.isActive !== undefined) {
    if (user.role === "ADMIN" && input.isActive === false) {
      const activeAdminCount = await prisma.user.count({
        where: { role: "ADMIN", isActive: true },
      });
      if (activeAdminCount <= 1) throw new Error("Last active administrator cannot be deactivated");
    }
  }
  const passwordHash = input.password ? await hashPassword(input.password) : undefined;
  return prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.fullName ? { fullName: input.fullName } : {}),
      ...(input.role ? { role: input.role } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(passwordHash ? { passwordHash } : {}),
    },
    select: { id: true, fullName: true, email: true, role: true, isActive: true, createdAt: true, updatedAt: true },
  });
}
