import { prisma } from '../../../../config/database';
import { BadRequestError, NotFoundError } from '../../../../common/errors/app-error';

export class AdminProductsService {
  async listProducts(search?: string) {
    const where = search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { brand: { contains: search, mode: 'insensitive' as const } },
            { store: { name: { contains: search, mode: 'insensitive' as const } } },
          ],
        }
      : {};

    const products = await prisma.product.findMany({
      where,
      take: 100,
      orderBy: { createdAt: 'desc' },
      include: {
        category: {
          include: { parent: { select: { id: true, name: true } } },
        },
        store: { select: { id: true, name: true } },
        variants: true,
      },
    });

    return products.map((p) => {
      const parentCat = p.category.parent;
      const images =
        p.galleryUrls.length > 0
          ? p.galleryUrls
          : p.imageUrl
          ? [p.imageUrl]
          : [];
      return {
        id: p.id,
        name: p.name,
        description: p.description || '',
        brand: p.brand,
        categoryId: parentCat ? parentCat.id : p.categoryId,
        categoryName: parentCat ? parentCat.name : p.category.name,
        subCategoryId: parentCat ? p.categoryId : '',
        subCategoryName: parentCat ? p.category.name : 'General',
        storeName: p.store.name,
        marketPrice: Number(p.originalPrice),
        sellingPrice: Number(p.sellingPrice),
        vendorPrice: Number(p.sellingPrice),
        sizes: Array.from(new Set(p.variants.map((v) => v.size))),
        color: p.variants[0]?.color || 'Multi',
        stock: p.variants.reduce((sum, v) => sum + v.stockQuantity, 0),
        isActive: p.isActive,
        images,
      };
    });
  }

  async createProduct(input: {
    name: string;
    brand: string;
    description?: string;
    categoryId: string;
    subCategoryId?: string;
    storeId?: string;
    sellingPrice: number;
    marketPrice?: number;
    color: string;
    sizes: string[];
    stock: number;
    isActive: boolean;
    images: string[];
  }) {
    let targetStoreId = input.storeId;
    if (!targetStoreId) {
      const firstStore = await prisma.store.findFirst({
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });
      if (!firstStore) {
        throw new BadRequestError('No store exists yet to attach this product');
      }
      targetStoreId = firstStore.id;
    }

    const effectiveCategoryId = input.subCategoryId || input.categoryId;
    const market = input.marketPrice && input.marketPrice >= input.sellingPrice
      ? input.marketPrice
      : input.sellingPrice;
    const discountPercent =
      market > input.sellingPrice
        ? Math.round(((market - input.sellingPrice) / market) * 100)
        : 0;

    const primaryImg = input.images[0] || '';
    const perVariantStock = Math.max(
      1,
      Math.floor(input.stock / Math.max(1, input.sizes.length))
    );

    const created = await prisma.product.create({
      data: {
        storeId: targetStoreId,
        categoryId: effectiveCategoryId,
        name: input.name,
        brand: input.brand,
        description: input.description,
        sellingPrice: input.sellingPrice,
        originalPrice: market,
        discountPercent,
        imageUrl: primaryImg,
        galleryUrls: input.images,
        isActive: input.isActive,
        variants: {
          create: input.sizes.map((size) => ({
            size,
            color: input.color || 'Multi',
            stockQuantity: perVariantStock,
          })),
        },
      },
      include: {
        category: { include: { parent: { select: { id: true, name: true } } } },
        store: { select: { name: true } },
        variants: true,
      },
    });

    return {
      id: created.id,
      name: created.name,
      brand: created.brand,
      description: created.description || '',
      categoryId: input.categoryId,
      categoryName: created.category.parent?.name || created.category.name,
      subCategoryId: input.subCategoryId || '',
      subCategoryName: created.category.parent ? created.category.name : 'General',
      storeName: created.store.name,
      marketPrice: Number(created.originalPrice),
      sellingPrice: Number(created.sellingPrice),
      vendorPrice: Number(created.sellingPrice),
      sizes: created.variants.map((v) => v.size),
      color: input.color,
      stock: created.variants.reduce((sum, v) => sum + v.stockQuantity, 0),
      isActive: created.isActive,
      images: created.galleryUrls,
    };
  }

  async updateProduct(
    id: string,
    input: {
      name?: string;
      brand?: string;
      description?: string;
      categoryId?: string;
      subCategoryId?: string;
      sellingPrice?: number;
      marketPrice?: number;
      isActive?: boolean;
      images?: string[];
    }
  ) {
    const existing = await prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Product not found');
    }

    const effectiveCategoryId = input.subCategoryId || input.categoryId;

    const updated = await prisma.product.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.brand !== undefined ? { brand: input.brand } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(effectiveCategoryId ? { categoryId: effectiveCategoryId } : {}),
        ...(input.sellingPrice !== undefined ? { sellingPrice: input.sellingPrice } : {}),
        ...(input.marketPrice !== undefined ? { originalPrice: input.marketPrice } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.images !== undefined
          ? {
              imageUrl: input.images[0] || '',
              galleryUrls: input.images,
            }
          : {}),
      },
    });

    return updated;
  }
}
