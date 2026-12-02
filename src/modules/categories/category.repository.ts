import { prisma } from '../../config/database';
import { Category } from '@prisma/client';

export type CategoryWithMeta = Category & {
  children: (Category & { products: { storeId: string }[] })[];
  products: { storeId: string }[];
};

export class CategoryRepository {
  async findAll(): Promise<CategoryWithMeta[]> {
    return prisma.category.findMany({
      where: { parentId: null, isActive: true },
      include: {
        children: {
          where: { isActive: true },
          orderBy: { sortOrder: 'asc' },
          include: {
            products: {
              where: {
                isActive: true,
                store: { isActive: true },
              },
              select: { storeId: true },
            },
          },
        },
        products: {
          where: {
            isActive: true,
            store: { isActive: true },
          },
          select: { storeId: true },
        },
      },
      orderBy: { sortOrder: 'asc' },
    });
  }
}
