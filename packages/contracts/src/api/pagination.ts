import { z } from 'zod';

export const PaginationMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});

export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

export const CoverageMetadataSchema = z.object({
  totalPools: z.number().int().min(0),
  classifiablePools: z.number().int().min(0),
  unclassifiablePools: z.number().int().min(0),
  eventSupportedDexIds: z.array(z.string()),
  eventHistoryStartNote: z.string(),
  snapshotCollectionStartAt: z.string().datetime().nullable(),
});

export type CoverageMetadata = z.infer<typeof CoverageMetadataSchema>;

export const ApiErrorEnvelopeSchema = z.object({
  statusCode: z.number().int(),
  error: z.string(),
  message: z.string(),
  path: z.string(),
  timestamp: z.string().datetime(),
});

export type ApiErrorEnvelope = z.infer<typeof ApiErrorEnvelopeSchema>;
