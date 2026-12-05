import { prisma } from '../../../../config/database';
import { CreateVendorProductInput, UpdateVendorProductInput, CreateProductVariantInput } from './product.validator';

export class VendorProductRepository {
  async findByStoreId(storeId: string, search?: string, categoryId?: string) {
    return prisma.product.findMany({
      where: {
        storeId,
        ...(categoryId ? { categoryId } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { brand: { contains: search, mode: 'insensitive' } },
                { description: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        variants: { where: { isActive: true } },
        category: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findById(productId: string) {
    return prisma.product.findUnique({
      where: { id: productId },
      include: {
        variants: { where: { isActive: true } },
        category: true,
        store: true,
      },
    });
  }

  async create(data: CreateVendorProductInput & { storeId: string }) {
    const calculatedDiscount =
      data.discountPercent ??
      (data.originalPrice > data.sellingPrice
        ? Math.round(((data.originalPrice - data.sellingPrice) / data.originalPrice) * 100)
        : 0);

    return prisma.product.create({
      data: {
        storeId: data.storeId,
        categoryId: data.categoryId,
        name: data.name,
        brand: data.brand,
        description: data.description || null,
        sellingPrice: data.sellingPrice,
        originalPrice: data.originalPrice,
        discountPercent: calculatedDiscount,
        imageUrl: data.imageUrl,
        galleryUrls: data.galleryUrls || [],
        isExpressDelivery: data.isExpressDelivery ?? true,
        deliveryEta: data.deliveryEta || '25 mins',
        isActive: true,
        variants: {
          create: data.variants.map((v) => ({
            size: v.size,
            color: v.color,
            stockQuantity: v.stockQuantity,
            sku: v.sku || `SKU-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            isActive: true,
          })),
        },
      },
      include: {
        variants: true,
        category: true,
      },
    });
  }

  async update(productId: string, data: UpdateVendorProductInput) {
    const existing = await prisma.product.findUnique({
      where: { id: productId },
      include: { variants: true },
    });
    if (!existing) {
      throw new Error(`Product '${productId}' not found`);
    }

    const nextSelling = data.sellingPrice ?? Number(existing.sellingPrice);
    const nextOriginal = data.originalPrice ?? Number(existing.originalPrice);
    const calculatedDiscount =
      data.discountPercent ??
      (nextOriginal > nextSelling
        ? Math.round(((nextOriginal - nextSelling) / nextOriginal) * 100)
        : 0);

    await prisma.product.update({
      where: { id: productId },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.categoryId ? { categoryId: data.categoryId } : {}),
        ...(data.brand ? { brand: data.brand } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.sellingPrice !== undefined ? { sellingPrice: data.sellingPrice } : {}),
        ...(data.originalPrice !== undefined ? { originalPrice: data.originalPrice } : {}),
        discountPercent: calculatedDiscount,
        ...(data.imageUrl ? { imageUrl: data.imageUrl } : {}),
        ...(data.galleryUrls ? { galleryUrls: data.galleryUrls } : {}),
        ...(data.isExpressDelivery !== undefined ? { isExpressDelivery: data.isExpressDelivery } : {}),
        ...(data.deliveryEta ? { deliveryEta: data.deliveryEta } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });

    if (data.variants && data.variants.length > 0) {
      const existingByKey = new Map(
        existing.variants.map((v) => [`${v.size}::${v.color}`.toLowerCase(), v])
      );
      const keepKeys = new Set<string>();

      for (const incoming of data.variants) {
        const key = `${incoming.size}::${incoming.color}`.toLowerCase();
        keepKeys.add(key);
        const match = existingByKey.get(key);
        if (match) {
          await prisma.productVariant.update({
            where: { id: match.id },
            data: {
              stockQuantity: incoming.stockQuantity,
              ...(incoming.sku ? { sku: incoming.sku } : {}),
              isActive: true,
            },
          });
        } else {
          await prisma.productVariant.create({
            data: {
              productId,
              size: incoming.size,
              color: incoming.color,
              stockQuantity: incoming.stockQuantity,
              sku:
                incoming.sku ||
                `SKU-${productId.slice(0, 4)}-${incoming.size}-${incoming.color}-${Math.floor(Math.random() * 1000)}`,
              isActive: true,
            },
          });
        }
      }

      const removedIds = existing.variants
        .filter((v) => !keepKeys.has(`${v.size}::${v.color}`.toLowerCase()))
        .map((v) => v.id);

      if (removedIds.length > 0) {
        await prisma.productVariant.deleteMany({
          where: {
            id: { in: removedIds },
            orderItems: { none: {} },
            cartItems: { none: {} },
          },
        });
        await prisma.productVariant.updateMany({
          where: { id: { in: removedIds } },
          data: { isActive: false, stockQuantity: 0 },
        });
      }
    }

    return prisma.product.findUnique({
      where: { id: productId },
      include: {
        variants: { where: { isActive: true } },
        category: true,
      },
    });
  }

  async addVariant(productId: string, variant: CreateProductVariantInput) {
    return prisma.productVariant.create({
      data: {
        productId,
        size: variant.size,
        color: variant.color,
        stockQuantity: variant.stockQuantity,
        sku: variant.sku || `SKU-${productId.slice(0, 4)}-${variant.size}-${variant.color}`,
        isActive: true,
      },
    });
  }

  async updateVariantStock(variantId: string, stockQuantity: number) {
    return prisma.productVariant.update({
      where: { id: variantId },
      data: { stockQuantity },
    });
  }

  async delete(productId: string) {
    return prisma.product.update({
      where: { id: productId },
      data: { isActive: false },
    });
  }
}
