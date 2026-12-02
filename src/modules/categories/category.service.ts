import { CategoryRepository } from './category.repository';

export interface CategoryModel {
  id: string;
  name: string;
  icon: string;
  imageUrl?: string;
  productCount?: number;
  storeCount?: number;
  subcategories: CategoryModel[];
}

export class CategoryService {
  constructor(private readonly categoryRepo: CategoryRepository = new CategoryRepository()) {}

  async getAllCategories(): Promise<CategoryModel[]> {
    try {
      const dbCategories = await this.categoryRepo.findAll();
      if (!dbCategories || dbCategories.length === 0) {
        return [];
      }

      return dbCategories.map((c) => {
        const allProducts = [
          ...c.products,
          ...c.children.flatMap((sub) => sub.products),
        ];
        const distinctStoreIds = new Set(allProducts.map((p) => p.storeId));
        return {
          id: c.id,
          name: c.name,
          icon: c.icon,
          imageUrl: c.imageUrl || undefined,
          productCount: allProducts.length,
          storeCount: distinctStoreIds.size,
          subcategories: c.children.map((sub) => ({
            id: sub.id,
            name: sub.name,
            icon: sub.icon,
            imageUrl: sub.imageUrl || undefined,
            productCount: sub.products.length,
            storeCount: new Set(sub.products.map((p) => p.storeId)).size,
            subcategories: [],
          })),
        };
      });
    } catch {
      return [];
    }
  }

  async getQuickCategories(): Promise<CategoryModel[]> {
    const all = await this.getAllCategories();
    return all.slice(0, 10);
  }
}
