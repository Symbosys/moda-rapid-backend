import { VendorStoreRepository } from './store.repository';
import { CreateVendorStoreInput, UpdateVendorStoreInput } from './store.validator';
import { ConflictError, ForbiddenError, NotFoundError } from '../../../../common/errors/app-error';
import { logger } from '../../../../common/utils/logger';
import { VendorDiskStore } from '../../utils/vendor-disk-store';
import { VendorRepository } from '../../vendor.repository';

type StoreRecord = Record<string, unknown> & {
  id: string;
  name: string;
  rating?: number;
  isOpen?: boolean;
  openingTime?: string | null;
  closingTime?: string | null;
};

const STORES_FILE = 'vendor_stores.json';
const DEFAULT_STORE_BANNER =
  'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=800&q=80';

export class VendorStoreService {
  constructor(
    private readonly storeRepo: VendorStoreRepository = new VendorStoreRepository(),
    private readonly vendorRepo: VendorRepository = new VendorRepository()
  ) {}

  private normalizeBannerUrls(
    primary?: string | null,
    gallery?: string[] | null,
    fallbackSingle?: string | null
  ): string[] {
    const merged: string[] = [];
    const pushUnique = (value?: string | null) => {
      const trimmed = typeof value === 'string' ? value.trim() : '';
      if (trimmed.length > 0 && !merged.includes(trimmed)) {
        merged.push(trimmed);
      }
    };

    if (Array.isArray(gallery)) {
      for (const item of gallery) {
        pushUnique(item);
      }
    }
    pushUnique(primary);
    if (merged.length === 0) {
      pushUnique(fallbackSingle);
    }
    if (merged.length === 0) {
      merged.push(DEFAULT_STORE_BANNER);
    }
    return merged.slice(0, 10);
  }

  private enrichStoreWithGallery(
    store: StoreRecord,
    cache?: Record<string, unknown>
  ): StoreRecord {
    const resolvedCache =
      cache || VendorDiskStore.loadRecord<StoreRecord | StoreRecord[]>(STORES_FILE);
    const cachedRecord = resolvedCache[store.id] as StoreRecord | undefined;
    const savedGallery = Array.isArray(resolvedCache[`bannerGallery_${store.id}`])
      ? (resolvedCache[`bannerGallery_${store.id}`] as string[])
      : Array.isArray(cachedRecord?.bannerUrls)
        ? (cachedRecord?.bannerUrls as string[])
        : undefined;

    const currentPrimary =
      typeof store.bannerUrl === 'string' && store.bannerUrl.trim().length > 0
        ? store.bannerUrl.trim()
        : DEFAULT_STORE_BANNER;

    const bannerUrls = this.normalizeBannerUrls(currentPrimary, savedGallery);
    return {
      ...store,
      bannerUrl: bannerUrls[0],
      bannerUrls,
    };
  }

  private generateSlug(name: string): string {
    const baseSlug = name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`;
  }

  async createStore(vendorId: string, input: CreateVendorStoreInput): Promise<StoreRecord> {
    const slug = input.slug || this.generateSlug(input.name);
    const bannerUrls = this.normalizeBannerUrls(
      input.bannerUrls?.[0] ?? input.bannerUrl,
      input.bannerUrls
    );
    const repoInput: CreateVendorStoreInput = {
      ...input,
      bannerUrl: bannerUrls[0],
    };
    let store: StoreRecord | null = null;

    try {
      const existingSlug = await this.storeRepo.findBySlug(slug);
      if (existingSlug) {
        throw new ConflictError(`Store with slug '${slug}' already exists`);
      }
      store = (await this.storeRepo.create({ ...repoInput, slug, vendorId })) as unknown as StoreRecord;
      logger.info(`Vendor store '${store.name}' created in PostgreSQL`);
    } catch (e) {
      if (e instanceof ConflictError) throw e;
      logger.warn(`Prisma vendor store create fallback: ${(e as Error)?.message || e}`);
      const now = new Date().toISOString();
      store = {
        id: `store_${Date.now()}`,
        name: input.name,
        slug,
        phone: input.phone,
        email: input.email || null,
        bannerUrl: bannerUrls[0],
        bannerUrls,
        logoUrl: input.logoUrl || null,
        addressText: input.addressText,
        city: input.city,
        pincode: input.pincode,
        latitude: input.latitude,
        longitude: input.longitude,
        rating: 4.8,
        reviewCount: 0,
        isOpen: true,
        isActive: true,
        estimatedDeliveryTime: input.estimatedDeliveryTime || '20-30 min',
        serviceRadiusKm: input.serviceRadiusKm || 7.0,
        isBrandStore: input.isBrandStore || false,
        brandName: input.brandName || null,
        openingTime: input.openingTime || '09:00 AM',
        closingTime: input.closingTime || '10:00 PM',
        vendorId,
        createdAt: now,
        updatedAt: now,
      };
    }

    store = {
      ...store,
      bannerUrl: bannerUrls[0],
      bannerUrls,
    };

    const cache = VendorDiskStore.loadRecord<StoreRecord | StoreRecord[] | string[]>(STORES_FILE);
    cache[store.id] = store;
    cache[`bannerGallery_${store.id}`] = bannerUrls;
    cache[`vendor_${vendorId}`] = store;
    const existingList = Array.isArray(cache[`vendorList_${vendorId}`])
      ? (cache[`vendorList_${vendorId}`] as StoreRecord[])
      : [];
    cache[`vendorList_${vendorId}`] = [
      ...existingList.filter((s) => s.id !== store!.id),
      store,
    ];
    VendorDiskStore.saveRecord(STORES_FILE, cache);

    await this.vendorRepo.attachStoreId(vendorId, store.id);
    return store;
  }

  async getStoresByVendorId(vendorId: string): Promise<StoreRecord[]> {
    const vendor = await this.vendorRepo.findById(vendorId);
    const cache = VendorDiskStore.loadRecord<StoreRecord | StoreRecord[] | string[]>(STORES_FILE);
    try {
      const rows = await this.storeRepo.findAllByVendorId(vendorId, vendor?.storeId);
      if (rows && rows.length > 0) {
        return (rows as unknown as StoreRecord[]).map((row) =>
          this.enrichStoreWithGallery(row, cache)
        );
      }
    } catch {
      // Fallback to cache
    }

    const listFromCache = cache[`vendorList_${vendorId}`];
    if (Array.isArray(listFromCache) && listFromCache.length > 0) {
      return (listFromCache as StoreRecord[]).map((row) =>
        this.enrichStoreWithGallery(row, cache)
      );
    }
    const single =
      (vendor?.storeId ? (cache[vendor.storeId] as StoreRecord | undefined) : undefined) ||
      (cache[`vendor_${vendorId}`] as StoreRecord | undefined);
    return single ? [this.enrichStoreWithGallery(single, cache)] : [];
  }

  async getStoreByVendorId(vendorId: string, storeId?: string): Promise<StoreRecord | null> {
    const resolvedStoreId = storeId || (await this.vendorRepo.findById(vendorId))?.storeId || undefined;
    const cache = VendorDiskStore.loadRecord<StoreRecord | StoreRecord[] | string[]>(STORES_FILE);

    if (resolvedStoreId) {
      try {
        const dbStore = await this.storeRepo.findById(resolvedStoreId);
        if (dbStore) return this.enrichStoreWithGallery(dbStore as unknown as StoreRecord, cache);
      } catch {
        // Fallback to cache
      }
    }

    const cached =
      (resolvedStoreId ? (cache[resolvedStoreId] as StoreRecord | undefined) : null) ||
      (cache[`vendor_${vendorId}`] as StoreRecord | undefined) ||
      null;
    return cached ? this.enrichStoreWithGallery(cached, cache) : null;
  }

  private async ensureOwnership(vendorId: string, storeId: string) {
    const [vendor, dbStore] = await Promise.all([
      this.vendorRepo.findById(vendorId),
      this.storeRepo.findById(storeId).catch(() => null),
    ]);

    if (dbStore) {
      if (dbStore.vendorId === vendorId || vendor?.storeId === storeId) {
        return;
      }
      if (dbStore.vendorId && dbStore.vendorId !== vendorId) {
        throw new ForbiddenError('You do not have permission to modify another store');
      }
      if (vendor?.storeId && vendor.storeId !== storeId) {
        throw new ForbiddenError('You do not have permission to modify another store');
      }
      return;
    }

    if (vendor?.storeId && vendor.storeId !== storeId) {
      const cache = VendorDiskStore.loadRecord<StoreRecord | StoreRecord[]>(STORES_FILE);
      const listFromCache = cache[`vendorList_${vendorId}`];
      const ownsInCache =
        Array.isArray(listFromCache) && listFromCache.some((s) => s.id === storeId);
      if (!ownsInCache) {
        throw new ForbiddenError('You do not have permission to modify another store');
      }
    }
  }

  async selectActiveStore(vendorId: string, storeId: string): Promise<StoreRecord> {
    await this.ensureOwnership(vendorId, storeId);
    const store = await this.getStoreByVendorId(vendorId, storeId);
    if (!store) {
      throw new NotFoundError(`Store '${storeId}' not found`);
    }
    await this.vendorRepo.attachStoreId(vendorId, storeId);
    return store;
  }

  async updateStore(vendorId: string, storeId: string, input: UpdateVendorStoreInput): Promise<StoreRecord> {
    await this.ensureOwnership(vendorId, storeId);

    const hasBannerUpdate =
      input.bannerUrls !== undefined || input.bannerUrl !== undefined;
    const resolvedBannerUrls = hasBannerUpdate
      ? this.normalizeBannerUrls(
          input.bannerUrls?.[0] ?? input.bannerUrl,
          input.bannerUrls
        )
      : undefined;

    const repoInput: UpdateVendorStoreInput = {
      ...input,
      ...(resolvedBannerUrls ? { bannerUrl: resolvedBannerUrls[0] } : {}),
    };

    let updated: StoreRecord | null = null;
    try {
      updated = (await this.storeRepo.update(storeId, repoInput)) as unknown as StoreRecord;
    } catch {
      const cache = VendorDiskStore.loadRecord<StoreRecord>(STORES_FILE);
      const existing = cache[storeId];
      if (!existing) {
        throw new NotFoundError(`Store '${storeId}' not found`);
      }
      updated = {
        ...existing,
        ...repoInput,
        id: storeId,
        updatedAt: new Date().toISOString(),
      };
    }

    const cache = VendorDiskStore.loadRecord<StoreRecord | StoreRecord[] | string[]>(STORES_FILE);
    if (resolvedBannerUrls) {
      cache[`bannerGallery_${storeId}`] = resolvedBannerUrls;
      updated = {
        ...updated,
        bannerUrl: resolvedBannerUrls[0],
        bannerUrls: resolvedBannerUrls,
      };
    } else {
      updated = this.enrichStoreWithGallery(updated, cache);
    }

    cache[storeId] = updated;
    cache[`vendor_${vendorId}`] = updated;
    const existingList = Array.isArray(cache[`vendorList_${vendorId}`])
      ? (cache[`vendorList_${vendorId}`] as StoreRecord[])
      : [];
    if (existingList.length > 0) {
      cache[`vendorList_${vendorId}`] = existingList.map((s) =>
        s.id === storeId ? updated! : s
      );
    }
    VendorDiskStore.saveRecord(STORES_FILE, cache);
    return updated;
  }

  async toggleStoreStatus(
    vendorId: string,
    storeId: string,
    isOpen: boolean,
    openingTime?: string,
    closingTime?: string
  ): Promise<StoreRecord> {
    await this.ensureOwnership(vendorId, storeId);

    let updated: StoreRecord | null = null;
    try {
      updated = (await this.storeRepo.toggleStatus(storeId, isOpen, openingTime, closingTime)) as unknown as StoreRecord;
    } catch {
      const cache = VendorDiskStore.loadRecord<StoreRecord>(STORES_FILE);
      const existing = cache[storeId];
      if (!existing) {
        throw new NotFoundError(`Store '${storeId}' not found`);
      }
      updated = {
        ...existing,
        id: storeId,
        isOpen,
        ...(openingTime !== undefined ? { openingTime } : {}),
        ...(closingTime !== undefined ? { closingTime } : {}),
        updatedAt: new Date().toISOString(),
      };
    }

    const cache = VendorDiskStore.loadRecord<StoreRecord>(STORES_FILE);
    cache[storeId] = updated;
    cache[`vendor_${vendorId}`] = updated;
    VendorDiskStore.saveRecord(STORES_FILE, cache);
    return updated;
  }
}
