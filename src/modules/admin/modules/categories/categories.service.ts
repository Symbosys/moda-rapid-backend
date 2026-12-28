import { prisma } from '../../../../config/database';
import { NotFoundError } from '../../../../common/errors/app-error';

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') +
    '-' +
    Math.random().toString(36).slice(2, 6)
  );
}

export class AdminCategoriesService {
  async listCategories() {
    const categories = await prisma.category.findMany({
      where: { parentId: null },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        _count: { select: { products: true } },
      },
    });

    return categories.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.icon || '',
      imageUrl: c.imageUrl || '',
      productCount: c._count.products,
      isActive: c.isActive,
    }));
  }

  async listSubCategories(categoryId?: string) {
    const subs = await prisma.category.findMany({
      where: categoryId ? { parentId: categoryId } : { parentId: { not: null } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    return subs.map((s) => ({
      id: s.id,
      categoryId: s.parentId || '',
      name: s.name,
      description: s.icon || '',
      isActive: s.isActive,
    }));
  }

  async createCategory(input: {
    name: string;
    description?: string;
    imageUrl?: string;
    icon?: string;
    parentId?: string;
  }) {
    const created = await prisma.category.create({
      data: {
        name: input.name,
        slug: slugify(input.name),
        icon: input.description || input.icon || '🛍️',
        imageUrl: input.imageUrl,
        parentId: input.parentId || null,
      },
    });

    return {
      id: created.id,
      categoryId: created.parentId || '',
      name: created.name,
      description: created.icon,
      productCount: 0,
      isActive: created.isActive,
    };
  }

  async updateCategory(
    id: string,
    input: { name?: string; description?: string; imageUrl?: string; isActive?: boolean }
  ) {
    const existing = await prisma.category.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Category not found');
    }

    const updated = await prisma.category.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { icon: input.description } : {}),
        ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });

    return {
      id: updated.id,
      categoryId: updated.parentId || '',
      name: updated.name,
      description: updated.icon,
      isActive: updated.isActive,
    };
  }
}
