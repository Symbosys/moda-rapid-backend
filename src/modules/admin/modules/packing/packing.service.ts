import { prisma } from '../../../../config/database';
import { NotFoundError } from '../../../../common/errors/app-error';

export class AdminPackingService {
  async listProducts() {
    const products = await prisma.packingBagProduct.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return products.map((p) => ({
      id: p.id,
      title: p.title,
      price: Number(p.price),
      stockQuantity: p.stockQuantity,
      minOrderQty: p.minOrderQty,
      material: p.material,
      images: p.images,
      isActive: p.isActive,
    }));
  }

  async createProduct(input: {
    title: string;
    price: number;
    stockQuantity: number;
    minOrderQty: number;
    material: string;
    images: string[];
    isActive: boolean;
  }) {
    const created = await prisma.packingBagProduct.create({ data: input });
    return {
      id: created.id,
      title: created.title,
      price: Number(created.price),
      stockQuantity: created.stockQuantity,
      minOrderQty: created.minOrderQty,
      material: created.material,
      images: created.images,
      isActive: created.isActive,
    };
  }

  async deleteProduct(id: string) {
    const existing = await prisma.packingBagProduct.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Packing bag product not found');
    await prisma.packingBagProduct.delete({ where: { id } });
    return { deletedId: id };
  }

  async listOrders() {
    const orders = await prisma.packingBagOrder.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      vendorName: o.vendorName,
      productTitle: o.productTitle,
      quantity: o.quantity,
      totalAmount: Number(o.totalAmount),
      status: o.status as 'DELIVERED' | 'DISPATCHED' | 'PENDING',
      createdAt: o.createdAt.toISOString().slice(0, 10),
    }));
  }
}
