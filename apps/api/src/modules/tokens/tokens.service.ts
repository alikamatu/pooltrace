import { Inject, Injectable } from '@nestjs/common';
import type { Prisma, Token } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';

export interface UpsertTokenInput {
  networkId: string;
  address: string;
  name?: string | null;
  symbol?: string | null;
  decimals?: number | null;
  imageUrl?: string | null;
  rawPayload: Record<string, unknown>;
}

@Injectable()
export class TokensService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async upsertToken(input: UpsertTokenInput): Promise<Token> {
    return this.prisma.token.upsert({
      where: {
        networkId_address: {
          networkId: input.networkId,
          address: input.address,
        },
      },
      update: {
        name: input.name ?? undefined,
        symbol: input.symbol ?? undefined,
        decimals: input.decimals ?? undefined,
        imageUrl: input.imageUrl ?? undefined,
        rawPayload: input.rawPayload as Prisma.InputJsonValue,
      },
      create: {
        networkId: input.networkId,
        address: input.address,
        name: input.name ?? null,
        symbol: input.symbol ?? null,
        decimals: input.decimals ?? null,
        imageUrl: input.imageUrl ?? null,
        rawPayload: input.rawPayload as Prisma.InputJsonValue,
      },
    });
  }
}
