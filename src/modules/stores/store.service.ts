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
  constructor(private readonly storeRepo: StoreRepository = new StoreRepository()) {}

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

  async getNearbyStores(query: NearbyStoresQueryInput): Promise<NearbyShopModel[]> {
    try {
      const isBrandFilter =
        query.type === 'brand' ? true : query.type === 'boutique' ? false : undefined;
      const categoryFilter = (query.categoryId || query.category)?.trim();

      const stores = await this.storeRepo.findAllActive({
        isBrandStore: isBrandFilter,
        brandName: query.brandName,
        category: categoryFilter,
      });

      return stores.map((s) => {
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

        return {
          id: s.id,
          name: s.name,
          imageUrl: s.bannerUrl,
          distance: `${distKm} km`,
          estimatedDeliveryTime: s.estimatedDeliveryTime,
          rating: s.rating,
          reviewCount: s.reviewCount,
          productCount: s.products.length,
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
        };
      });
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
