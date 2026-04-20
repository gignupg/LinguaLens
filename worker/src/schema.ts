import { z } from 'zod';

export const TranslateModeSchema = z.enum(['word', 'phrase', 'sentence']);

export const CaptionSchema = z.object({
  idx: z.number().int().nonnegative(),
  text: z.string().min(1),
});

export const HoveredSpanSchema = z
  .object({
    startChar: z.number().int().nonnegative(),
    endChar: z.number().int().positive(),
  })
  .refine((s) => s.endChar > s.startChar, {
    message: 'endChar must be greater than startChar',
  });

export const TranslateRequestSchema = z
  .object({
    sourceLang: z.string().min(2),
    targetLang: z.string().min(2),
    videoId: z.string().min(1),
    captionWindow: z.array(CaptionSchema).min(1),
    hoveredCaptionIdx: z.number().int().nonnegative(),
    hoveredSpan: HoveredSpanSchema,
    mode: TranslateModeSchema,
  })
  .superRefine((req, ctx) => {
    const hovered = req.captionWindow.find((c) => c.idx === req.hoveredCaptionIdx);
    if (!hovered) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['hoveredCaptionIdx'],
        message: 'hoveredCaptionIdx not present in captionWindow',
      });
      return;
    }
    if (req.hoveredSpan.endChar > hovered.text.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['hoveredSpan', 'endChar'],
        message: 'hoveredSpan extends beyond the hovered caption text',
      });
    }
  });

export type TranslateRequest = z.infer<typeof TranslateRequestSchema>;

export const TranslateResponseSchema = z.object({
  translation: z.string().min(1),
  lemma: z.string().optional(),
  partOfSpeech: z.string().optional(),
  explanation: z.string().optional(),
  senseNote: z.string().optional(),
  model: z.string().optional(),
  promptVersion: z.string().optional(),
  cached: z.boolean().optional(),
});

export type TranslateResponse = z.infer<typeof TranslateResponseSchema>;
