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

export class VendorStoreService {
  constructor(
    private readonly storeRepo: VendorStoreRepository = new VendorStoreRepository(),
    private readonly vendorRepo: VendorRepository = new VendorRepository()
  ) {}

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
    let store: StoreRecord | null = null;

    try {
      const existingSlug = await this.storeRepo.findBySlug(slug);
      if (existingSlug) {
        throw new ConflictError(`Store with slug '${slug}' already exists`);
      }
      store = (await this.storeRepo.create({ ...input, slug })) as unknown as StoreRecord;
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
        bannerUrl:
          input.bannerUrl ||
          'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=800&q=80',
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

    const cache = VendorDiskStore.loadRecord<StoreRecord>(STORES_FILE);
    cache[store.id] = store;
    cache[`vendor_${vendorId}`] = store;
    VendorDiskStore.saveRecord(STORES_FILE, cache);

    await this.vendorRepo.attachStoreId(vendorId, store.id);
    return store;
  }

  async getStoreByVendorId(vendorId: string, storeId?: string): Promise<StoreRecord | null> {
    const resolvedStoreId = storeId || (await this.vendorRepo.findById(vendorId))?.storeId || undefined;

    if (resolvedStoreId) {
      try {
        const dbStore = await this.storeRepo.findById(resolvedStoreId);
        if (dbStore) return dbStore as unknown as StoreRecord;
      } catch {
        // Fallback to cache
      }
    }

    const cache = VendorDiskStore.loadRecord<StoreRecord>(STORES_FILE);
    return (
      (resolvedStoreId ? cache[resolvedStoreId] : null) ||
      cache[`vendor_${vendorId}`] ||
      null
    );
  }

  private async ensureOwnership(vendorId: string, storeId: string) {
    const vendor = await this.vendorRepo.findById(vendorId);
    if (vendor?.storeId && vendor.storeId !== storeId) {
      throw new ForbiddenError('You do not have permission to modify another store');
    }
  }

  async updateStore(vendorId: string, storeId: string, input: UpdateVendorStoreInput): Promise<StoreRecord> {
    await this.ensureOwnership(vendorId, storeId);

    let updated: StoreRecord | null = null;
    try {
      updated = (await this.storeRepo.update(storeId, input)) as unknown as StoreRecord;
    } catch {
      const cache = VendorDiskStore.loadRecord<StoreRecord>(STORES_FILE);
      const existing = cache[storeId];
      if (!existing) {
        throw new NotFoundError(`Store '${storeId}' not found`);
      }
      updated = {
        ...existing,
        ...input,
        id: storeId,
        updatedAt: new Date().toISOString(),
      };
    }

    const cache = VendorDiskStore.loadRecord<StoreRecord>(STORES_FILE);
    cache[storeId] = updated;
    cache[`vendor_${vendorId}`] = updated;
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
