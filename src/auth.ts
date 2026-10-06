import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import bcrypt from "bcryptjs";
import { authConfig } from "./auth.config";
import { db } from "@/db";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: DrizzleAdapter(db) as any,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        rememberMe: { label: "Remember Me", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const foundUser = await db.query.user.findFirst({
          where: (users, { eq }) => eq(users.email, credentials.email as string),
          with: {
            tenantUsers: true,
          },
        });

        if (!foundUser || !foundUser.password) return null;

        const isPasswordValid = await bcrypt.compare(
          credentials.password as string,
          foundUser.password
        );

        if (!isPasswordValid) return null;

        return {
          id: foundUser.id,
          email: foundUser.email,
          name: foundUser.name,
          isSuperAdmin: foundUser.isSuperAdmin,
          tenants: (foundUser.tenantUsers || []).map((t) => ({ tenantId: t.tenantId, role: t.role })),
          rememberMe: credentials.rememberMe === "true",
        } as any;
      },
    }),
  ],
});
