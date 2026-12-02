import { prisma } from '../../config/database';
import { Store } from '@prisma/client';

export type StoreWithCategorySummary = Store & {
  products: {
    id: string;
    category: {
      name: string;
      parent: { name: string } | null;
    };
  }[];
};

export class StoreRepository {
  async findAllActive(filter?: {
    isBrandStore?: boolean;
    brandName?: string;
    category?: string;
  }): Promise<StoreWithCategorySummary[]> {
    const rawCategory = filter?.category?.trim();
    const hasCategoryFilter =
      Boolean(rawCategory) &&
      !['all', 'offers'].includes(rawCategory!.toLowerCase());

    return prisma.store.findMany({
      where: {
        isActive: true,
        ...(filter?.isBrandStore !== undefined
          ? { isBrandStore: filter.isBrandStore }
          : {}),
        ...(filter?.brandName
          ? { brandName: { equals: filter.brandName, mode: 'insensitive' } }
          : {}),
        ...(hasCategoryFilter
          ? {
              products: {
                some: {
                  isActive: true,
                  OR: [
                    { categoryId: rawCategory },
                    {
                      category: {
                        slug: { equals: rawCategory, mode: 'insensitive' },
                      },
                    },
                    {
                      category: {
                        name: { equals: rawCategory, mode: 'insensitive' },
                      },
                    },
                    {
                      category: {
                        parentId: rawCategory,
                      },
                    },
                    {
                      category: {
                        parent: {
                          slug: { equals: rawCategory, mode: 'insensitive' },
                        },
                      },
                    },
                    {
                      category: {
                        parent: {
                          name: { equals: rawCategory, mode: 'insensitive' },
                        },
                      },
                    },
                  ],
                },
              },
            }
          : {}),
      },
      include: {
        products: {
          where: { isActive: true },
          select: {
            id: true,
            category: {
              select: {
                name: true,
                parent: {
                  select: { name: true },
                },
              },
            },
          },
        },
      },
      orderBy: { rating: 'desc' },
    });
  }

  async findBrandStores(): Promise<Store[]> {
    return prisma.store.findMany({
      where: { isActive: true, isBrandStore: true },
      orderBy: { rating: 'desc' },
    });
  }

  async findById(storeId: string): Promise<Store | null> {
    return prisma.store.findUnique({
      where: { id: storeId },
    });
  }
}
