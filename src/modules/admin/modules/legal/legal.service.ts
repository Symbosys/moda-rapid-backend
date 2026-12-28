import { prisma } from '../../../../config/database';

export class AdminLegalService {
  async listDocuments() {
    return prisma.legalDocument.findMany({
      orderBy: { type: 'asc' },
    });
  }

  async upsertDocument(input: {
    type: string;
    title: string;
    content: string;
    isPublished: boolean;
  }) {
    return prisma.legalDocument.upsert({
      where: { type: input.type },
      update: {
        title: input.title,
        content: input.content,
        isPublished: input.isPublished,
      },
      create: input,
    });
  }
}
