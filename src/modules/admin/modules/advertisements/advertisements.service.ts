import { prisma } from '../../../../config/database';
import { NotFoundError } from '../../../../common/errors/app-error';

export class AdminAdvertisementsService {
  async listAds() {
    const ads = await prisma.advertisement.findMany({
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
    });
    return ads;
  }

  async createAd(input: {
    title: string;
    description: string;
    link: string;
    imageUrl?: string;
    displayOrder: number;
    isActive: boolean;
  }) {
    return prisma.advertisement.create({ data: input });
  }

  async updateAd(
    id: string,
    input: Partial<{
      title: string;
      description: string;
      link: string;
      imageUrl?: string;
      displayOrder: number;
      isActive: boolean;
    }>
  ) {
    const existing = await prisma.advertisement.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Advertisement not found');
    return prisma.advertisement.update({ where: { id }, data: input });
  }

  async deleteAd(id: string) {
    const existing = await prisma.advertisement.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Advertisement not found');
    await prisma.advertisement.delete({ where: { id } });
    return { deletedId: id };
  }
}
