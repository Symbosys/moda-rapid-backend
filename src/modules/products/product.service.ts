import { ProductRepository, ProductWithDetails } from './product.repository';
import { ProductQueryInput, ProductSearchQueryInput } from './product.validator';
import { NotFoundError } from '../../common/errors/app-error';

export interface ProductClientModel {
  id: string;
  name: string;
  brand: string;
  sellingPrice: number;
  originalPrice: number;
  imageUrl: string;
  galleryUrls: string[];
  shopId: string;
  shopName: string;
  discountPercent?: number;
  rating?: number;
  reviewCount?: number;
  availableSizes: string[];
  availableColors: string[];
  deliveryEta?: string;
  isExpressDelivery: boolean;
  isWishlisted: boolean;
  isInStock: boolean;
  categoryId?: string;
  description?: string;
}

export class ProductService {
  constructor(private readonly productRepo: ProductRepository = new ProductRepository()) {}

  private mapToClientModel(p: ProductWithDetails, isWishlisted = false): ProductClientModel {
    const sizes = Array.from(new Set(p.variants.map((v) => v.size))).filter(Boolean);
    const colors = Array.from(new Set(p.variants.map((v) => v.color))).filter(Boolean);
    const totalStock = p.variants.reduce((acc, curr) => acc + curr.stockQuantity, 0);

    const galleryUrls = Array.from(
      new Set(
        [p.imageUrl, ...(Array.isArray(p.galleryUrls) ? p.galleryUrls : [])].filter(
          (u): u is string => typeof u === 'string' && u.trim().length > 0
        )
      )
    );

    return {
      id: p.id,
      name: p.name,
      brand: p.brand,
      sellingPrice: Number(p.sellingPrice),
      originalPrice: Number(p.originalPrice),
      imageUrl: p.imageUrl,
      galleryUrls,
      shopId: p.storeId,
      shopName: p.store ? p.store.name : 'Style Studio',
      discountPercent: p.discountPercent || undefined,
      rating: p.rating,
      reviewCount: p.reviewCount,
      availableSizes: sizes.length > 0 ? sizes : ['S', 'M', 'L', 'XL'],
      availableColors: colors.length > 0 ? colors : ['Black', 'Navy', 'White'],
      deliveryEta: p.deliveryEta || '25 mins',
      isExpressDelivery: p.isExpressDelivery,
      isWishlisted,
      isInStock: totalStock > 0 || p.variants.length === 0,
      categoryId: p.categoryId,
      description: p.description || undefined,
    };
  }

  async getProducts(query: Partial<ProductQueryInput> = {}): Promise<ProductClientModel[]> {
    try {
      const where: Record<string, unknown> = {};
      if (query.categoryId && !['all', 'offers'].includes(query.categoryId.trim().toLowerCase())) {
        const cat = query.categoryId.trim();
        where.OR = [
          { categoryId: cat },
          { category: { slug: { equals: cat, mode: 'insensitive' } } },
          { category: { name: { equals: cat, mode: 'insensitive' } } },
        ];
      }
      if (query.storeId) where.storeId = query.storeId;
      if (query.brand) {
        where.brand = { equals: query.brand.trim(), mode: 'insensitive' };
      }

      const skip = ((query.page || 1) - 1) * (query.limit || 20);
      const dbProducts = await this.productRepo.findMany(where, skip, query.limit || 20);

      return dbProducts.map((p) => this.mapToClientModel(p));
    } catch {
      return [];
    }
  }

  async getProductById(id: string): Promise<ProductClientModel> {
    const p = await this.productRepo.findById(id);
    if (!p) {
      throw new NotFoundError('Product not found');
    }
    return this.mapToClientModel(p);
  }

  async getSimilarProducts(id: string): Promise<ProductClientModel[]> {
    try {
      const current = await this.getProductById(id);
      if (current.categoryId) {
        const list = await this.productRepo.findSimilar(current.categoryId, id);
        return list.map((p) => this.mapToClientModel(p));
      }
      return [];
    } catch {
      return [];
    }
  }

  async searchProducts(query: ProductSearchQueryInput): Promise<ProductClientModel[]> {
    const all = await this.getProducts({ page: 1, limit: 50 });
    const keyword = query.q.trim().toLowerCase();

    if (!keyword) {
      return all;
    }

    return all.filter((p) => {
      const matchesName = p.name.toLowerCase().includes(keyword);
      const matchesBrand = p.brand.toLowerCase().includes(keyword);
      const matchesShop = p.shopName.toLowerCase().includes(keyword);
      return matchesName || matchesBrand || matchesShop;
    });
  }

  async getSuggestions(prefix: string): Promise<string[]> {
    const clean = prefix.trim().toLowerCase();
    const defaults = [
      'Denim Jackets',
      'Cotton Shirts',
      'Anarkali Kurti',
      'Puma Sneakers',
      'Formal Trousers',
      'Printed T-Shirts',
    ];

    if (!clean) return defaults.slice(0, 5);

    const matches = defaults.filter((d) => d.toLowerCase().includes(clean));
    return matches.length > 0 ? matches : defaults.slice(0, 4);
  }
}
