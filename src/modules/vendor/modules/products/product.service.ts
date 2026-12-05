import { prisma } from '../../../../config/database';
import { VendorProductRepository } from './product.repository';
import {
  CreateVendorProductInput,
  UpdateVendorProductInput,
  CreateProductVariantInput,
  VendorProductQueryInput,
} from './product.validator';
import { BadRequestError, NotFoundError } from '../../../../common/errors/app-error';
import { logger } from '../../../../common/utils/logger';
import { VendorDiskStore } from '../../utils/vendor-disk-store';
import { VendorRepository } from '../../vendor.repository';

interface VariantRecord {
  id: string;
  productId: string;
  size: string;
  color: string;
  stockQuantity: number;
  sku?: string | null;
  isActive: boolean;
}

type ProductRecord = Record<string, unknown> & {
  id: string;
  storeId: string;
  categoryId: string;
  name: string;
  brand: string;
  isActive?: boolean;
  variants?: VariantRecord[];
};

const PRODUCTS_FILE = 'vendor_products.json';

export class VendorProductService {
  constructor(
    private readonly productRepo: VendorProductRepository = new VendorProductRepository(),
    private readonly vendorRepo: VendorRepository = new VendorRepository()
  ) {}

  private enrichProductStock(product: ProductRecord) {
    const totalStock = (product.variants || []).reduce(
      (sum, v) => sum + (Number(v.stockQuantity) || 0),
      0
    );
    const stockStatus =
      totalStock === 0 ? 'out_of_stock' : totalStock <= 5 ? 'low_stock' : 'in_stock';
    return { ...product, totalStock, stockStatus };
  }

  async resolveVendorStoreId(vendorId: string, explicitStoreId?: string): Promise<string | null> {
    if (explicitStoreId && explicitStoreId.trim().length > 0) {
      return explicitStoreId.trim();
    }
    const vendor = await this.vendorRepo.findById(vendorId);
    return vendor?.storeId || null;
  }

  async getProducts(
    storeId: string,
    search?: string,
    categoryId?: string,
    query?: Partial<VendorProductQueryInput>
  ) {
    let list: ProductRecord[] = [];

    try {
      const dbList = await this.productRepo.findByStoreId(storeId, search, categoryId);
      if (dbList && dbList.length > 0) {
        list = dbList as unknown as ProductRecord[];
      }
    } catch (e) {
      logger.warn(`PostgreSQL get vendor products fallback for store ${storeId}: ${(e as Error)?.message || e}`);
    }

    if (list.length === 0) {
      const cache = VendorDiskStore.loadRecord<ProductRecord[]>(PRODUCTS_FILE);
      list = cache[storeId] || [];
      if (categoryId) {
        list = list.filter((p) => p.categoryId === categoryId);
      }
      if (search) {
        const q = search.toLowerCase();
        list = list.filter(
          (p) =>
            String(p.name || '').toLowerCase().includes(q) ||
            String(p.brand || '').toLowerCase().includes(q)
        );
      }
    }

    let enriched = list.map((p) => this.enrichProductStock(p));

    if (query?.stockStatus && query.stockStatus !== 'all') {
      enriched = enriched.filter((p) => p.stockStatus === query.stockStatus);
    }
    if (query?.inStockOnly === 'true') {
      enriched = enriched.filter((p) => p.totalStock > 0);
    }

    return enriched;
  }

  async getVendorProducts(vendorId: string, query: VendorProductQueryInput) {
    const storeId = await this.resolveVendorStoreId(vendorId, query.storeId);
    if (!storeId) {
      return [];
    }
    const items = await this.getProducts(storeId, query.search, query.categoryId, query);
    const offset = (query.page - 1) * query.limit;
    return items.slice(offset, offset + query.limit);
  }

  async getProductById(productId: string) {
    try {
      const product = await this.productRepo.findById(productId);
      if (product) return this.enrichProductStock(product as unknown as ProductRecord);
    } catch {
      // Fallback
    }

    const cache = VendorDiskStore.loadRecord<ProductRecord[]>(PRODUCTS_FILE);
    for (const list of Object.values(cache)) {
      const found = list.find((p) => p.id === productId);
      if (found) return this.enrichProductStock(found);
    }

    throw new NotFoundError(`Product with id '${productId}' not found`);
  }

  async createProduct(vendorId: string, input: CreateVendorProductInput) {
    const storeId = await this.resolveVendorStoreId(vendorId, input.storeId);
    if (!storeId) {
      throw new BadRequestError('Please complete Store Registration before adding products.');
    }

    const payload = { ...input, storeId };
    let created: ProductRecord | null = null;

    try {
      created = (await this.productRepo.create(payload)) as unknown as ProductRecord;
      logger.info(`Vendor product '${created.name}' created in PostgreSQL`);
    } catch (e) {
      logger.warn(`Prisma create vendor product fallback: ${(e as Error)?.message || e}`);
      const pid = `prod_${Date.now()}`;
      created = {
        id: pid,
        storeId,
        categoryId: payload.categoryId,
        name: payload.name,
        brand: payload.brand,
        description: payload.description || '',
        sellingPrice: payload.sellingPrice,
        originalPrice: payload.originalPrice,
        discountPercent:
          payload.discountPercent ??
          (payload.originalPrice > payload.sellingPrice
            ? Math.round(
                ((payload.originalPrice - payload.sellingPrice) / payload.originalPrice) * 100
              )
            : 0),
        imageUrl: payload.imageUrl,
        galleryUrls: payload.galleryUrls || [],
        isExpressDelivery: payload.isExpressDelivery ?? true,
        deliveryEta: payload.deliveryEta || '25 mins',
        isActive: true,
        variants: payload.variants.map((v, idx) => ({
          id: `var_${pid}_${idx}`,
          productId: pid,
          size: v.size,
          color: v.color,
          stockQuantity: v.stockQuantity,
          sku: v.sku || `SKU-${pid}-${v.size}-${v.color}`,
          isActive: true,
        })),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    const cache = VendorDiskStore.loadRecord<ProductRecord[]>(PRODUCTS_FILE);
    cache[storeId] = [created, ...(cache[storeId] || []).filter((p) => p.id !== created!.id)];
    VendorDiskStore.saveRecord(PRODUCTS_FILE, cache);

    return this.enrichProductStock(created);
  }

  async updateProduct(productId: string, input: UpdateVendorProductInput) {
    let updated: ProductRecord | null = null;
    try {
      updated = (await this.productRepo.update(productId, input)) as unknown as ProductRecord;
    } catch {
      const { variants: inputVariants, ...scalarUpdates } = input;
      const cache = VendorDiskStore.loadRecord<ProductRecord[]>(PRODUCTS_FILE);
      for (const [storeId, list] of Object.entries(cache)) {
        const idx = list.findIndex((p) => p.id === productId);
        if (idx >= 0) {
          const nextVariants: VariantRecord[] | undefined = inputVariants
            ? inputVariants.map((v, vIdx) => ({
                id: `var_${productId}_${vIdx}`,
                productId,
                size: v.size,
                color: v.color,
                stockQuantity: v.stockQuantity,
                sku: v.sku || `SKU-${productId}-${v.size}-${v.color}`,
                isActive: true,
              }))
            : list[idx].variants;
          list[idx] = {
            ...list[idx],
            ...scalarUpdates,
            ...(nextVariants ? { variants: nextVariants } : {}),
            updatedAt: new Date().toISOString(),
          };
          cache[storeId] = list;
          VendorDiskStore.saveRecord(PRODUCTS_FILE, cache);
          return this.enrichProductStock(list[idx]);
        }
      }
    }

    if (!updated) {
      throw new NotFoundError(`Product '${productId}' not found`);
    }

    const storeId = String(updated.storeId || '');
    if (storeId) {
      const cache = VendorDiskStore.loadRecord<ProductRecord[]>(PRODUCTS_FILE);
      const list = cache[storeId] || [];
      cache[storeId] = [updated, ...list.filter((p) => p.id !== updated!.id)];
      VendorDiskStore.saveRecord(PRODUCTS_FILE, cache);
    }

    return this.enrichProductStock(updated);
  }

  async toggleAvailability(productId: string, isActive: boolean) {
    try {
      const row = await prisma.product.update({
        where: { id: productId },
        data: { isActive },
        include: { variants: true, category: true },
      });
      return this.enrichProductStock(row as unknown as ProductRecord);
    } catch {
      const cache = VendorDiskStore.loadRecord<ProductRecord[]>(PRODUCTS_FILE);
      for (const [storeId, list] of Object.entries(cache)) {
        const idx = list.findIndex((p) => p.id === productId);
        if (idx >= 0) {
          list[idx] = { ...list[idx], isActive, updatedAt: new Date().toISOString() };
          cache[storeId] = list;
          VendorDiskStore.saveRecord(PRODUCTS_FILE, cache);
          return this.enrichProductStock(list[idx]);
        }
      }
      throw new NotFoundError(`Product '${productId}' not found`);
    }
  }

  async addVariant(productId: string, input: CreateProductVariantInput) {
    let created: VariantRecord | null = null;
    try {
      created = (await this.productRepo.addVariant(productId, input)) as unknown as VariantRecord;
    } catch {
      created = {
        id: `var_${Date.now()}`,
        productId,
        ...input,
        isActive: true,
      };
    }

    const cache = VendorDiskStore.loadRecord<ProductRecord[]>(PRODUCTS_FILE);
    for (const [storeId, list] of Object.entries(cache)) {
      const product = list.find((p) => p.id === productId);
      if (product) {
        product.variants = [...(product.variants || []), created];
        cache[storeId] = list;
        VendorDiskStore.saveRecord(PRODUCTS_FILE, cache);
        break;
      }
    }

    return created;
  }

  async updateVariantStock(productId: string, variantId: string, stockQuantity: number) {
    try {
      await this.productRepo.updateVariantStock(variantId, stockQuantity);
    } catch {
      // fallback
    }

    const cache = VendorDiskStore.loadRecord<ProductRecord[]>(PRODUCTS_FILE);
    for (const [storeId, list] of Object.entries(cache)) {
      const product = list.find((p) => p.id === productId);
      if (product && product.variants) {
        const variant = product.variants.find((v) => v.id === variantId);
        if (variant) {
          variant.stockQuantity = stockQuantity;
          cache[storeId] = list;
          VendorDiskStore.saveRecord(PRODUCTS_FILE, cache);
          return variant;
        }
      }
    }

    return { id: variantId, productId, stockQuantity };
  }

  async deleteProduct(productId: string) {
    try {
      await this.productRepo.delete(productId);
    } catch {
      // fallback
    }

    const cache = VendorDiskStore.loadRecord<ProductRecord[]>(PRODUCTS_FILE);
    for (const [storeId, list] of Object.entries(cache)) {
      const idx = list.findIndex((p) => p.id === productId);
      if (idx >= 0) {
        list[idx].isActive = false;
        cache[storeId] = list;
        VendorDiskStore.saveRecord(PRODUCTS_FILE, cache);
        break;
      }
    }

    return { success: true, productId, message: 'Product deactivated successfully' };
  }
}
