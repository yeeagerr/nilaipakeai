import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Nodemailer from "next-auth/providers/nodemailer";
import { PrismaAdapter } from "@auth/prisma-adapter";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";
import { trackEvent } from "@/lib/analytics";

const providers = [
  ...(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
    ? [
        Google({
          clientId: process.env.AUTH_GOOGLE_ID,
          clientSecret: process.env.AUTH_GOOGLE_SECRET,
          authorization: {
            params: {
              scope: "openid email profile",
            },
          },
        }),
      ]
    : []),
  Nodemailer({
    server: process.env.EMAIL_SERVER ?? "smtp://localhost:1025",
    from: process.env.EMAIL_FROM ?? "noreply@koreksiai.local",
    async sendVerificationRequest({ identifier, url, provider }) {
      const transport = nodemailer.createTransport(provider.server);
      try {
        await transport.sendMail({
          to: identifier,
          from: provider.from,
          subject: "Masuk ke KoreksiAI",
          text: `Klik tautan berikut untuk masuk ke KoreksiAI:\n${url}\n`,
          html: `<p>Klik tautan berikut untuk masuk ke <strong>KoreksiAI</strong>:</p><p><a href="${url}">${url}</a></p>`,
        });
      } catch (err) {
        if (process.env.NODE_ENV !== "production") {
          console.warn(
            `\n[auth][dev-magic-link] SMTP tidak tersedia (${(err as Error).message}).\nBuka tautan masuk ini di browser untuk ${identifier}:\n${url}\n`
          );
          return;
        }
        throw err;
      }
    },
  }),
];

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  session: {
    strategy: "database",
  },
  pages: {
    signIn: "/login",
  },
  providers,
  events: {
    async createUser({ user }) {
      if (user.id) {
        await trackEvent({
          userId: user.id,
          event: "signup",
          properties: { email: user.email },
        });
      }
    },
    async linkAccount({ user, account }) {
      if (user.id && account.provider === "google") {
        await prisma.user
          .update({
            where: { id: user.id },
            data: { googleSub: account.providerAccountId },
          })
          .catch(() => {});
      }
    },
  },
  callbacks: {
    async session({ session, user }) {
      if (session.user && user) {
        session.user.id = user.id;
      }
      return session;
    },
  },
});
