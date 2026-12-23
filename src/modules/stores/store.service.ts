import { NotFoundError } from '../../common/errors/app-error';
import { StoreRepository } from './store.repository';
import { NearbyStoresQueryInput } from './store.validator';

export interface NearbyShopModel {
  id: string;
  name: string;
  imageUrl: string;
  distance: string; // e.g. "0.5 km"
  estimatedDeliveryTime: string; // e.g. "20-30 min"
  rating: number;
  reviewCount?: number;
  productCount: number;
  isOpen: boolean;
  categories: string[];
  isBrandStore: boolean;
  brandName?: string;
  vendorId?: string | null;
  addressText?: string;
  city?: string;
  pincode?: string;
  logoUrl?: string;
  tag?: string;
  offerText?: string;
}

export class StoreService {
  private static readonly cacheTtlMs = 30_000;
  private static readonly storesCache = new Map<
    string,
    { expiresAt: number; data: NearbyShopModel[] }
  >();

  constructor(private readonly storeRepo: StoreRepository = new StoreRepository()) {}

  static clearCache(): void {
    StoreService.storesCache.clear();
  }

  // Haversine distance in km
  private calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Number((R * c).toFixed(1));
  }

  async getNearbyStores(
    query: Omit<NearbyStoresQueryInput, 'limit' | 'strictRadius'> & {
      limit?: number;
      strictRadius?: boolean;
    }
  ): Promise<NearbyShopModel[]> {
    try {
      const categoryFilter = (query.categoryId || query.category)?.trim() || '';
      const roundedLat = Number.isFinite(query.lat) ? query.lat.toFixed(3) : '0';
      const roundedLng = Number.isFinite(query.lng) ? query.lng.toFixed(3) : '0';
      const cacheKey = [
        query.type || 'all',
        query.brandName || '',
        categoryFilter,
        roundedLat,
        roundedLng,
        String(query.radius ?? 8),
        String(Boolean(query.strictRadius)),
        String(query.limit ?? ''),
      ].join('|');

      const cached = StoreService.storesCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.data;
      }

      const isBrandFilter =
        query.type === 'brand' ? true : query.type === 'boutique' ? false : undefined;

      const stores = await this.storeRepo.findAllActive({
        isBrandStore: isBrandFilter,
        brandName: query.brandName,
        category: categoryFilter || undefined,
      });

      const mapped = stores.map((s) => {
        const distKm = this.calculateDistance(query.lat, query.lng, s.latitude, s.longitude);
        const categorySet = new Set<string>();
        for (const prod of s.products) {
          if (prod.category.parent?.name) {
            categorySet.add(prod.category.parent.name);
          }
          if (prod.category.name) {
            categorySet.add(prod.category.name);
          }
        }

        const effectiveRadius = Math.max(query.radius || 8.0, s.serviceRadiusKm || 7.0);

        return {
          distKm,
          withinRadius: distKm <= effectiveRadius,
          model: {
            id: s.id,
            name: s.name,
            imageUrl: s.bannerUrl,
            distance: `${distKm} km`,
            estimatedDeliveryTime: s.estimatedDeliveryTime,
            rating: s.rating,
            reviewCount: s.reviewCount,
            productCount: s._count.products,
            isOpen: s.isOpen,
            categories: Array.from(categorySet),
            isBrandStore: s.isBrandStore,
            brandName: s.brandName || undefined,
            vendorId: s.vendorId ?? null,
            addressText: s.addressText,
            city: s.city,
            pincode: s.pincode,
            logoUrl: s.logoUrl || undefined,
            tag: s.isBrandStore ? 'VERIFIED OUTLET • 30 MIN' : 'LOCAL BOUTIQUE',
          } satisfies NearbyShopModel,
        };
      });

      // Keep only in-radius stores whenever matches exist (or strictly if requested)
      const inRadius = mapped.filter((item) => item.withinRadius);
      const selected =
        query.strictRadius || inRadius.length > 0 ? inRadius : mapped;

      // Sort: open stores first -> nearest distance -> highest rating
      selected.sort((a, b) => {
        if (a.model.isOpen !== b.model.isOpen) return a.model.isOpen ? -1 : 1;
        if (a.distKm !== b.distKm) return a.distKm - b.distKm;
        return b.model.rating - a.model.rating;
      });

      const result = (query.limit ? selected.slice(0, query.limit) : selected).map(
        (item) => item.model
      );

      StoreService.storesCache.set(cacheKey, {
        expiresAt: Date.now() + StoreService.cacheTtlMs,
        data: result,
      });

      return result;
    } catch {
      return [];
    }
  }

  async getBrandStores(lat = 28.5584, lng = 77.2023): Promise<NearbyShopModel[]> {
    return this.getNearbyStores({
      lat,
      lng,
      radius: 12.0,
      type: 'brand',
      strictRadius: false,
    });
  }

  async getStoreById(storeId: string) {
    const store = await this.storeRepo.findById(storeId);
    if (!store) {
      throw new NotFoundError('Store not found');
    }
    return store;
  }
}
