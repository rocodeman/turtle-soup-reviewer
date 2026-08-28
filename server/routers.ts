import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { generateSettlement, generateSoupCase, judgeQuestion } from "./agnes";

const transcriptItem = z.object({
  speaker: z.enum(["keeper", "player"]),
  text: z.string().min(1).max(2000),
});

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  turtleSoup: router({
    generateCase: publicProcedure
      .input(z.object({ excludedTitles: z.array(z.string().min(1).max(200)).max(20).default([]) }))
      .mutation(async ({ input }) => generateSoupCase(input.excludedTitles)),
    judgeQuestion: publicProcedure
      .input(
        z.object({
          title: z.string().min(1).max(200),
          surface: z.array(z.string().min(1).max(1000)).min(1).max(5),
          truth: z.string().min(1).max(4000),
          question: z.string().min(1).max(2000),
          transcript: z.array(transcriptItem).max(80),
        }),
      )
      .mutation(async ({ input }) => judgeQuestion(input)),
    settle: publicProcedure
      .input(
        z.object({
          title: z.string().min(1).max(200),
          surface: z.array(z.string().min(1).max(1000)).min(1).max(5),
          truth: z.string().min(1).max(4000),
          transcript: z.array(transcriptItem).max(80),
          playerAnswer: z.string().max(2000).optional(),
        }),
      )
      .mutation(async ({ input }) => generateSettlement(input)),
  }),
});

export type AppRouter = typeof appRouter;
