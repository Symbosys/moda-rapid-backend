import crypto from 'crypto';
import { prisma } from '../../config/database';
import { logger } from '../../common/utils/logger';
import { OrderRepository, OrderWithRelations } from './order.repository';
import { CartService, CartItemClientModel } from '../cart/cart.service';
import { AddressService } from '../addresses/address.service';
import { CouponService } from '../coupons/coupon.service';
import { PaymentService } from '../payments/payment.service';
import { VendorNotificationService } from '../vendor/modules/notifications/notification.service';
import { CreateOrderInput, CancelOrderInput, ReturnOrderInput } from './order.validator';
import { BadRequestError, NotFoundError } from '../../common/errors/app-error';
import { CryptoUtil } from '../../common/utils/crypto';
import { PushNotificationService } from '../../common/services/push-notification.service';
import { TrackingGateway } from '../tracking/tracking.gateway';
import { DispatchService } from '../delivery/dispatch.service';
import { AddressTag, OrderStatusEnum, PaymentMethodType } from '@prisma/client';

export interface OrderClientModel {
  id: string;
  items: {
    id: string;
    product: {
      id: string;
      name: string;
      brand: string;
      sellingPrice: number;
      originalPrice: number;
      imageUrl: string;
      shopId: string;
      shopName: string;
    };
    selectedSize: string;
    selectedColor: string;
    quantity: number;
    shopId: string;
    shopName: string;
    unitPrice: number;
    totalPrice: number;
  }[];
  shopId: string;
  shopName: string;
  storeLocation?: {
    latitude: number;
    longitude: number;
  };
  deliveryAddress: {
    id: string;
    tag: string;
    houseNo: string;
    area: string;
    landmark?: string;
    city: string;
    pincode: string;
    contactPhone: string;
    latitude?: number;
    longitude?: number;
    isDefault?: boolean;
    displayAddress?: string;
  };
  subtotal: number;
  deliveryFee: number;
  platformFee: number;
  tax: number;
  discount: number;
  totalAmount: number;
  paymentMethod: string;
  isPaid: boolean;
  orderStatus: string;
  stepIndex: number;
  placedAt: string;
  estimatedDeliveryMinutes: number;
  deliveryOtp?: string;
  deliveryPartner?: {
    name: string;
    phone: string;
    rating: number;
    vehicleNumber: string;
    avatar: string;
    currentLocation?: { latitude: number; longitude: number };
  };
  cancellationReason?: string | null;
  returnStatus?: string | null;
}

export class OrderService {
  private static localOrders: Map<string, OrderClientModel[]> = new Map();

  constructor(
    private readonly orderRepo: OrderRepository = new OrderRepository(),
    private readonly cartService: CartService = new CartService(),
    private readonly addressService: AddressService = new AddressService(),
    private readonly paymentService: PaymentService = new PaymentService(),
    private readonly couponService: CouponService = new CouponService(),
    private readonly vendorNotificationService: VendorNotificationService = new VendorNotificationService()
  ) {}

  private mapStatusToStepIndex(status: string): number {
    const map: Record<string, number> = {
      ORDER_PLACED: 1,
      ORDER_ACCEPTED: 2,
      PREPARING_ORDER: 3,
      READY_FOR_PICKUP: 4,
      PARTNER_ASSIGNED: 5,
      PICKED_UP: 6,
      OUT_FOR_DELIVERY: 7,
      DELIVERED: 8,
      CANCELLED: -1,
    };
    return map[status] || 1;
  }

  private mapToClientModel(o: OrderWithRelations): OrderClientModel {
    const partner = o.assignment
      ? {
          name: o.assignment.partner.name,
          phone: o.assignment.partner.phone,
          rating: o.assignment.partner.rating,
          vehicleNumber: o.assignment.partner.vehicleNumber,
          avatar: o.assignment.partner.avatar,
          currentLocation:
            o.assignment.partner.latitude != null && o.assignment.partner.longitude != null
              ? {
                  latitude: o.assignment.partner.latitude,
                  longitude: o.assignment.partner.longitude,
                }
              : undefined,
        }
      : undefined;

    const formattedPaymentMethod =
      o.paymentMethod === 'UPI'
        ? 'Online Payment (UPI)'
        : o.paymentMethod === 'COD'
        ? 'Cash on Delivery'
        : o.paymentMethod === 'CARD'
        ? 'Debit / Credit Card'
        : 'Net Banking';

    return {
      id: o.id,
      shopId: o.storeId,
      shopName: o.store ? o.store.name : 'Style Studio',
      storeLocation: o.store
        ? {
            latitude: o.store.latitude,
            longitude: o.store.longitude,
          }
        : undefined,
      deliveryAddress: {
        id: o.deliveryAddress.id,
        tag: o.deliveryAddress.tag === 'HOME' ? 'Home' : 'Work',
        houseNo: o.deliveryAddress.houseNo,
        area: o.deliveryAddress.area,
        landmark: o.deliveryAddress.landmark || undefined,
        city: o.deliveryAddress.city,
        pincode: o.deliveryAddress.pincode,
        contactPhone: o.deliveryAddress.contactPhone,
        latitude: o.deliveryAddress.latitude,
        longitude: o.deliveryAddress.longitude,
        displayAddress: `${o.deliveryAddress.houseNo}, ${o.deliveryAddress.area}, ${o.deliveryAddress.city}`,
      },
      items: o.items.map((i) => ({
        id: i.id,
        product: {
          id: i.productId,
          name: i.productName,
          brand: i.brand,
          sellingPrice: Number(i.unitPrice),
          originalPrice: Number(i.unitPrice) * 1.5,
          imageUrl: i.imageUrl,
          shopId: o.storeId,
          shopName: o.store ? o.store.name : 'Style Studio',
        },
        selectedSize: i.size,
        selectedColor: i.color,
        quantity: i.quantity,
        shopId: o.storeId,
        shopName: o.store ? o.store.name : 'Style Studio',
        unitPrice: Number(i.unitPrice),
        totalPrice: Number(i.totalPrice),
      })),
      subtotal: Number(o.subtotal),
      deliveryFee: Number(o.deliveryFee),
      platformFee: Number(o.platformFee),
      tax: Number(o.tax),
      discount: Number(o.discount),
      totalAmount: Number(o.totalAmount),
      paymentMethod: formattedPaymentMethod,
      isPaid: o.isPaid,
      orderStatus: o.orderStatus,
      stepIndex: this.mapStatusToStepIndex(o.orderStatus),
      placedAt: o.placedAt.toISOString(),
      estimatedDeliveryMinutes: o.estimatedDeliveryMinutes,
      deliveryOtp: o.deliveryOtp || o.assignment?.deliveryOtp || '',
      deliveryPartner: partner,
      cancellationReason: o.cancellationReason,
      returnStatus: o.returnStatus,
    };
  }

  private async resolveOrderVariantId(
    productId: string,
    productName: string,
    size: string,
    color: string,
    quantity: number
  ): Promise<string> {
    const variants = await prisma.productVariant.findMany({
      where: { productId },
      orderBy: { createdAt: 'asc' },
    });

    if (variants.length === 0) {
      const created = await prisma.productVariant.create({
        data: {
          productId,
          size: size.trim() || 'M',
          color: color.trim() || 'Default',
          stockQuantity: 10,
          sku: `SKU-${productId.slice(0, 6)}-${Date.now()}`,
          isActive: true,
        },
      });
      return created.id;
    }

    const targetSize = (size || 'M').trim().toLowerCase();
    const targetColor = (color || 'Default').trim().toLowerCase();
    const isGenericColor = targetColor === 'default' || targetColor === 'standard';

    const exact = variants.find(
      (v) =>
        v.isActive &&
        v.size.trim().toLowerCase() === targetSize &&
        v.color.trim().toLowerCase() === targetColor
    );
    const bySize = variants.find(
      (v) => v.isActive && v.size.trim().toLowerCase() === targetSize
    );
    const matched = exact ?? (isGenericColor ? bySize : undefined) ?? bySize;

    if (!matched) {
      throw new BadRequestError(
        `Size ${size} is currently unavailable for ${productName}.`
      );
    }

    if (matched.stockQuantity < quantity) {
      throw new BadRequestError(
        matched.stockQuantity <= 0
          ? `${productName} (Size ${matched.size}) is out of stock.`
          : `Only ${matched.stockQuantity} unit(s) available for ${productName} (Size ${matched.size}).`
      );
    }

    return matched.id;
  }

  private toPrismaAddressTag(rawTag?: string): AddressTag {
    const upper = (rawTag || 'HOME').trim().toUpperCase();
    if (upper === 'WORK') return 'WORK';
    if (upper === 'OTHER') return 'OTHER';
    return 'HOME';
  }

  async createOrder(userId: string, input: CreateOrderInput) {
    let cart = await this.cartService.getCart(userId);

    if (input.items && input.items.length > 0) {
      const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
      const dbProducts = await prisma.product.findMany({
        where: { id: { in: productIds } },
        include: { store: true },
      });
      const productMap = new Map(dbProducts.map((p) => [p.id, p]));

      const rebuiltItems: CartItemClientModel[] = [];
      for (const item of input.items) {
        const dbProd = productMap.get(item.productId);
        if (!dbProd) continue;
        const unitPrice = Number(dbProd.sellingPrice);
        const size = item.size || 'M';
        const color = item.color || 'Default';
        rebuiltItems.push({
          id: `${dbProd.id}_${size}_${color}`,
          product: {
            id: dbProd.id,
            name: dbProd.name,
            brand: dbProd.brand,
            sellingPrice: unitPrice,
            originalPrice: Number(dbProd.originalPrice),
            imageUrl: dbProd.imageUrl,
            galleryUrls: Array.isArray(dbProd.galleryUrls)
              ? dbProd.galleryUrls
              : [dbProd.imageUrl],
            shopId: dbProd.storeId,
            shopName: dbProd.store?.name || 'Style Studio',
            availableSizes: [size],
            availableColors: [color],
            isExpressDelivery: dbProd.isExpressDelivery,
            isWishlisted: false,
            isInStock: true,
            categoryId: dbProd.categoryId,
          },
          selectedSize: size,
          selectedColor: color,
          quantity: item.quantity,
          shopId: dbProd.storeId,
          shopName: dbProd.store?.name || 'Style Studio',
          unitPrice,
          totalPrice: unitPrice * item.quantity,
        });
      }

      if (rebuiltItems.length > 0) {
        const subtotal = rebuiltItems.reduce((sum, i) => sum + i.totalPrice, 0);
        const couponCode = input.couponCode?.trim().toUpperCase() || null;
        let discount = 0;
        if (couponCode) {
          try {
            discount = this.couponService.calculateDiscount(couponCode, subtotal).discountAmount;
          } catch {
            discount = 0;
          }
        }
        const deliveryFee = couponCode === 'FREESHIP' || subtotal >= 999 ? 0 : 40;
        const platformFee = 15;
        const tax = Math.round(subtotal * 0.05);
        cart = {
          items: rebuiltItems,
          activeShopId: rebuiltItems[0].shopId,
          activeShopName: rebuiltItems[0].shopName,
          totalItemCount: rebuiltItems.reduce((sum, i) => sum + i.quantity, 0),
          subtotal,
          deliveryFee,
          platformFee,
          tax,
          discount,
          appliedCoupon: couponCode,
          totalAmount: Math.max(0, subtotal - discount + deliveryFee + platformFee + tax),
        };
      }
    }

    if (cart.items.length === 0) {
      throw new BadRequestError('Cannot place an order with an empty cart');
    }

    const addresses = await this.addressService.getAddresses(userId);
    const matchedAddress = addresses.find((a) => a.id === input.addressId) || addresses[0];
    const selectedAddress = matchedAddress || (input.deliveryAddress
      ? {
          id: input.addressId,
          tag: input.deliveryAddress.tag || 'Home',
          houseNo: input.deliveryAddress.houseNo || 'Address Line 1',
          area: input.deliveryAddress.area || 'Local Area',
          landmark: input.deliveryAddress.landmark || '',
          city: input.deliveryAddress.city || 'Ranchi',
          pincode: input.deliveryAddress.pincode || '834001',
          contactPhone: input.deliveryAddress.contactPhone || '+919999999999',
          latitude: 23.35,
          longitude: 85.31,
          isDefault: true,
        }
      : null);

    if (!selectedAddress) {
      throw new BadRequestError('Valid delivery address is required');
    }

    const orderId = `MODAR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const isPaid = input.paymentMethod !== 'COD';
    const paymentMethodEnum = input.paymentMethod as PaymentMethodType;

    let orderData: OrderClientModel | null = null;

    try {
      const userRecord = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true },
      });

      const candidateStoreId = cart.activeShopId || cart.items[0].shopId;
      const storeRecord = candidateStoreId
        ? await prisma.store.findUnique({ where: { id: candidateStoreId } })
        : null;

      if (userRecord && storeRecord) {
        if (!storeRecord.isOpen) {
          throw new BadRequestError(
            `${storeRecord.name} is currently closed and not accepting orders.`
          );
        }

        let dbAddress = await prisma.address.findFirst({
          where: { id: selectedAddress.id, userId },
        });
        if (!dbAddress) {
          dbAddress = await prisma.address.findFirst({
            where: { userId },
            orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
          });
        }
        if (!dbAddress) {
          dbAddress = await prisma.address.create({
            data: {
              userId,
              tag: this.toPrismaAddressTag(selectedAddress.tag),
              houseNo: selectedAddress.houseNo || 'House 1',
              area: selectedAddress.area || 'Main Road',
              landmark: selectedAddress.landmark || null,
              city: selectedAddress.city || 'City',
              pincode: selectedAddress.pincode || '000000',
              contactPhone: selectedAddress.contactPhone || '+919999999999',
              latitude: typeof selectedAddress.latitude === 'number' ? selectedAddress.latitude : 23.35,
              longitude: typeof selectedAddress.longitude === 'number' ? selectedAddress.longitude : 85.31,
              isDefault: true,
            },
          });
        }

        const productIds = Array.from(new Set(cart.items.map((i) => i.product.id)));
        const existingDbProducts = await prisma.product.findMany({
          where: { id: { in: productIds } },
          select: { id: true, name: true, brand: true, imageUrl: true },
        });
        const existingProductSet = new Set(existingDbProducts.map((p) => p.id));

        if (productIds.every((id) => existingProductSet.has(id))) {
          const orderItemsPayload = await Promise.all(
            cart.items.map(async (item) => {
              const variantId = await this.resolveOrderVariantId(
                item.product.id,
                item.product.name,
                item.selectedSize,
                item.selectedColor,
                item.quantity
              );
              return {
                productId: item.product.id,
                variantId,
                productName: item.product.name,
                brand: item.product.brand || 'Moda Rapid',
                size: item.selectedSize,
                color: item.selectedColor,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                totalPrice: item.totalPrice,
                imageUrl: item.product.imageUrl || '',
              };
            })
          );

          const pickupOtp = CryptoUtil.generateNumericOtp(4);
          let deliveryOtp = CryptoUtil.generateNumericOtp(4);
          if (deliveryOtp === pickupOtp) {
            deliveryOtp = String((Number(deliveryOtp) + 1) % 10000).padStart(4, '0');
          }

          const persisted = await this.orderRepo.createOrder({
            id: orderId,
            userId,
            storeId: storeRecord.id,
            addressId: dbAddress.id,
            subtotal: cart.subtotal,
            deliveryFee: cart.deliveryFee,
            platformFee: cart.platformFee,
            tax: cart.tax,
            discount: cart.discount,
            totalAmount: cart.totalAmount,
            paymentMethod: paymentMethodEnum,
            isPaid,
            orderStatus: 'ORDER_PLACED',
            pickupOtp,
            deliveryOtp,
            estimatedDeliveryMinutes: 25,
            items: orderItemsPayload,
          });

          logger.info(
            `Order '${orderId}' persisted for '${storeRecord.name}' (pickupOtp: ${pickupOtp}, deliveryOtp: ${deliveryOtp})`
          );

          // Single fast lookup for store owner + auto-accept preference
          const ownerVendor = storeRecord.vendorId
            ? await prisma.vendor.findUnique({
                where: { id: storeRecord.vendorId },
                select: { id: true, isAutoAcceptOrders: true },
              })
            : await prisma.vendor.findFirst({
                where: { storeId: storeRecord.id },
                select: { id: true, isAutoAcceptOrders: true },
              });

          const shouldAutoAccept = Boolean(ownerVendor?.isAutoAcceptOrders);
          if (shouldAutoAccept) {
            await prisma.order.update({
              where: { id: orderId },
              data: { orderStatus: 'ORDER_ACCEPTED' },
            });
            persisted.orderStatus = 'ORDER_ACCEPTED';
          }

          orderData = this.mapToClientModel(persisted);

          // Send rich socket payload immediately so vendor UI updates with zero extra API round-trip
          TrackingGateway.emitStoreOrderEvent(storeRecord.id, {
            orderId,
            status: shouldAutoAccept ? 'ORDER_ACCEPTED' : 'ORDER_PLACED',
            type: 'NEW_ORDER',
            storeName: storeRecord.name,
            totalAmount: Math.round(cart.totalAmount),
            itemCount: orderItemsPayload.length,
            paymentMethod: paymentMethodEnum,
            autoAccepted: shouldAutoAccept,
            itemsPreview: orderItemsPayload.slice(0, 3).map((item) => ({
              productName: item.productName,
              quantity: item.quantity,
            })),
          });

          if (shouldAutoAccept) {
            TrackingGateway.emitOrderStatusUpdate(orderId, 'ORDER_ACCEPTED', 2);
            DispatchService.enqueueOrderDispatch(orderId);
          }

          // Fire DB notifications & FCM pushes in parallel without blocking checkout HTTP response
          const vendorId = ownerVendor?.id;
          const vendorTitle = shouldAutoAccept
            ? 'New Order Auto-Accepted!'
            : 'New Order Received!';
          const vendorMessage = `Order #${orderId} for ₹${Math.round(cart.totalAmount)} (${orderItemsPayload.length} item${orderItemsPayload.length > 1 ? 's' : ''}) received for ${storeRecord.name}.`;
          const customerTitle = shouldAutoAccept
            ? 'Order Confirmed! 🛍️'
            : 'Order Placed! 🎉';
          const customerBody = shouldAutoAccept
            ? `${storeRecord.name} auto-accepted your order #${orderId}. Assigning a nearby rider!`
            : `Your order #${orderId} has been sent to ${storeRecord.name}.`;
          const customerStatus = shouldAutoAccept ? 'ORDER_ACCEPTED' : 'ORDER_PLACED';

          setImmediate(() => {
            const tasks: Promise<unknown>[] = [
              PushNotificationService.sendToCustomer({
                userId,
                title: customerTitle,
                body: customerBody,
                orderId,
                status: customerStatus,
                type: 'ORDER',
              }),
            ];

            if (vendorId) {
              tasks.push(
                this.vendorNotificationService.createNotification({
                  vendorId,
                  title: vendorTitle,
                  message: vendorMessage,
                  type: 'order',
                  orderId,
                }),
                PushNotificationService.sendToVendor({
                  vendorId,
                  title: vendorTitle,
                  body: vendorMessage,
                  orderId,
                  type: 'NEW_ORDER',
                })
              );
            }

            void Promise.allSettled(tasks);
          });
        }
      }
    } catch (e) {
      if (e instanceof BadRequestError) {
        throw e;
      }
      logger.warn(`PostgreSQL createOrder fallback for user ${userId}: ${(e as Error)?.message || e}`);
    }

    if (!orderData) {
      orderData = {
        id: orderId,
        items: cart.items.map((i) => ({
          id: `${i.product.id}_${i.selectedSize}_${i.selectedColor}`,
          product: {
            id: i.product.id,
            name: i.product.name,
            brand: i.product.brand,
            sellingPrice: i.unitPrice,
            originalPrice: i.product.originalPrice,
            imageUrl: i.product.imageUrl,
            shopId: i.shopId,
            shopName: i.shopName,
          },
          selectedSize: i.selectedSize,
          selectedColor: i.selectedColor,
          quantity: i.quantity,
          shopId: i.shopId,
          shopName: i.shopName,
          unitPrice: i.unitPrice,
          totalPrice: i.totalPrice,
        })),
        shopId: cart.activeShopId || 's1',
        shopName: cart.activeShopName || 'Style Studio',
        deliveryAddress: {
          id: selectedAddress.id,
          tag: selectedAddress.tag,
          houseNo: selectedAddress.houseNo,
          area: selectedAddress.area,
          landmark: selectedAddress.landmark,
          city: selectedAddress.city,
          pincode: selectedAddress.pincode,
          contactPhone: selectedAddress.contactPhone,
          displayAddress: `${selectedAddress.houseNo}, ${selectedAddress.area}, ${selectedAddress.city}`,
        },
        subtotal: cart.subtotal,
        deliveryFee: cart.deliveryFee,
        platformFee: cart.platformFee,
        tax: cart.tax,
        discount: cart.discount,
        totalAmount: cart.totalAmount,
        paymentMethod:
          input.paymentMethod === 'UPI'
            ? 'Online Payment (UPI)'
            : input.paymentMethod === 'COD'
            ? 'Cash on Delivery'
            : input.paymentMethod,
        isPaid,
        orderStatus: 'ORDER_PLACED',
        stepIndex: 1,
        placedAt: new Date().toISOString(),
        estimatedDeliveryMinutes: 25,
        deliveryOtp: CryptoUtil.generateNumericOtp(4),
      };

      // Store in-memory only when DB persistence wasn't used
      const userOrders = OrderService.localOrders.get(userId) || [];
      OrderService.localOrders.set(userId, [orderData, ...userOrders]);
    }

    // Clear only the ordered store's items from cart (preserving other stores in multi-store cart)
    const orderedShopId = cart.activeShopId || cart.items[0]?.shopId;
    if (orderedShopId && input.items && input.items.length > 0) {
      await this.cartService.removeStoreItems(userId, orderedShopId);
    } else {
      await this.cartService.clearCart(userId);
    }

    // Initiate payment intent
    const paymentResult = await this.paymentService.initiatePayment({
      orderId,
      paymentMethod: paymentMethodEnum,
      amount: cart.totalAmount,
    });

    // Broadcast new order creation to Socket.io
    TrackingGateway.emitOrderStatusUpdate(orderId, 'ORDER_PLACED', 1);

    return {
      order: orderData,
      payment: paymentResult,
    };
  }

  async getUserOrders(userId: string, includeSamples = true): Promise<OrderClientModel[]> {
    const memoryOrders = OrderService.localOrders.get(userId) ?? [];
    try {
      const dbOrders = await this.orderRepo.findByUserId(userId);
      if (dbOrders.length > 0) {
        const persistedIds = new Set(dbOrders.map((order) => order.id));
        return [
          ...memoryOrders.filter((order) => !persistedIds.has(order.id)),
          ...dbOrders.map((order) => this.mapToClientModel(order)),
        ];
      }
    } catch {
      // offline pass
    }

    if (memoryOrders.length > 0 || !includeSamples) {
      return memoryOrders;
    }

    return [
      {
        id: 'MODAR-89241',
        shopId: 's1',
        shopName: 'Style Studio',
        deliveryAddress: {
          id: 'addr_1',
          tag: 'Home',
          houseNo: 'Flat 402, Block B',
          area: 'Green Park Extension',
          landmark: 'Near Metro Station Gate 2',
          city: 'New Delhi',
          pincode: '110016',
          contactPhone: '+91 98765 43210',
          displayAddress: 'Flat 402, Block B, Green Park Extension, New Delhi - 110016',
        },
        items: [
          {
            id: 'p1_M_Navy',
            product: {
              id: 'p1',
              name: 'Slim Fit Cotton Casual Shirt',
              brand: 'Roadster',
              sellingPrice: 899,
              originalPrice: 1599,
              imageUrl: 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c',
              shopId: 's1',
              shopName: 'Style Studio',
            },
            selectedSize: 'M',
            selectedColor: 'Navy Blue',
            quantity: 1,
            shopId: 's1',
            shopName: 'Style Studio',
            unitPrice: 899,
            totalPrice: 899,
          },
        ],
        subtotal: 899,
        deliveryFee: 40,
        platformFee: 15,
        tax: 45,
        discount: 0,
        totalAmount: 999,
        paymentMethod: 'Online Payment (UPI)',
        isPaid: true,
        orderStatus: 'OUT_FOR_DELIVERY',
        stepIndex: 7,
        placedAt: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
        estimatedDeliveryMinutes: 12,
        deliveryPartner: {
          name: 'Rahul Sharma',
          phone: '+91 98111 22334',
          rating: 4.9,
          vehicleNumber: 'DL 03 AB 4591',
          avatar: '🛵',
        },
      },
    ];
  }

  async getOrderById(orderId: string, userId: string, includeSamples = true): Promise<OrderClientModel> {
    const list = await this.getUserOrders(userId, includeSamples);
    const found = list.find((o) => o.id === orderId);

    if (!found) {
      throw new NotFoundError(`Order with ID ${orderId} not found`);
    }

    return found;
  }

  async advanceOrderStatus(orderId: string, userId: string, targetStatus?: string): Promise<OrderClientModel> {
    const order = await this.getOrderById(orderId, userId);

    const lifecycleSequence = [
      'ORDER_PLACED',
      'ORDER_ACCEPTED',
      'PREPARING_ORDER',
      'READY_FOR_PICKUP',
      'PARTNER_ASSIGNED',
      'PICKED_UP',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ];

    let nextStatus: string;
    if (targetStatus && lifecycleSequence.includes(targetStatus)) {
      nextStatus = targetStatus;
    } else {
      const currentIndex = lifecycleSequence.indexOf(order.orderStatus);
      if (currentIndex >= 0 && currentIndex < lifecycleSequence.length - 1) {
        nextStatus = lifecycleSequence[currentIndex + 1];
      } else {
        nextStatus = order.orderStatus;
      }
    }

    const nextStepIndex = this.mapStatusToStepIndex(nextStatus);

    const updated: OrderClientModel = {
      ...order,
      orderStatus: nextStatus,
      stepIndex: nextStepIndex,
      estimatedDeliveryMinutes: Math.max(0, 28 - nextStepIndex * 3),
    };

    // Update in-memory orders
    const userOrders = OrderService.localOrders.get(userId) || [];
    const updatedList = userOrders.map((o) => (o.id === orderId ? updated : o));
    OrderService.localOrders.set(userId, updatedList);

    try {
      await this.orderRepo.updateStatus(orderId, nextStatus as OrderStatusEnum);
    } catch {
      // offline fallback
    }

    // Broadcast real-time status update to connected Flutter clients via Socket.io
    TrackingGateway.emitOrderStatusUpdate(orderId, nextStatus, nextStepIndex);

    return updated;
  }

  async cancelOrder(orderId: string, userId: string, input: CancelOrderInput): Promise<OrderClientModel> {
    const order = await this.getOrderById(orderId, userId);

    if (order.stepIndex > 2) {
      throw new BadRequestError('Order cannot be cancelled after the store begins preparation');
    }

    const updated: OrderClientModel = {
      ...order,
      orderStatus: 'CANCELLED',
      stepIndex: -1,
      cancellationReason: input.reason,
    };

    const userOrders = OrderService.localOrders.get(userId) || [];
    const updatedList = userOrders.map((o) => (o.id === orderId ? updated : o));
    OrderService.localOrders.set(userId, updatedList);

    try {
      await this.orderRepo.updateStatus(orderId, 'CANCELLED' as OrderStatusEnum, input.reason);
      const dbOrder = await this.orderRepo.findById(orderId);
      if (dbOrder?.storeId) {
        TrackingGateway.emitStoreOrderEvent(dbOrder.storeId, {
          orderId,
          status: 'CANCELLED',
        });
        const vendorId =
          dbOrder.store?.vendorId ||
          (await prisma.vendor.findFirst({ where: { storeId: dbOrder.storeId }, select: { id: true } }))?.id;
        if (vendorId) {
          await this.vendorNotificationService.createNotification({
            vendorId,
            title: `Order #${orderId} Cancelled`,
            message: `Customer cancelled order #${orderId}. Reason: ${input.reason}`,
            type: 'order',
            orderId,
          });
        }
      }
    } catch {
      // offline fallback
    }

    TrackingGateway.emitOrderStatusUpdate(orderId, 'CANCELLED', -1);

    return updated;
  }

  async requestReturn(userId: string, input: ReturnOrderInput): Promise<OrderClientModel> {
    const orderId = input.orderId || (await this.getUserOrders(userId, false))[0]?.id;
    if (!orderId) {
      throw new NotFoundError('Order not found for return request');
    }
    const order = await this.getOrderById(orderId, userId, false);
    if (order.orderStatus !== 'DELIVERED') {
      throw new BadRequestError('Return or size exchange can only be requested after delivery.');
    }

    const requestType = input.type === 'EXCHANGE' ? 'EXCHANGE' : 'RETURN';
    const sizeNote =
      requestType === 'EXCHANGE' && input.preferredSize
        ? ` (New Size: ${input.preferredSize})`
        : '';
    const returnStatus =
      requestType === 'EXCHANGE'
        ? `Size Exchange Requested${sizeNote}: ${input.reason} (Pickup scheduled within 30 mins)`
        : `Return Requested: ${input.reason} (Pickup scheduled within 30 mins)`;

    const updated: OrderClientModel = {
      ...order,
      returnStatus,
    };

    const userOrders = OrderService.localOrders.get(userId) || [];
    const updatedList = userOrders.map((o) => (o.id === orderId ? updated : o));
    OrderService.localOrders.set(userId, updatedList);

    try {
      await this.orderRepo.updateReturnStatus(orderId, returnStatus);
      const dbOrder = await this.orderRepo.findById(orderId);
      if (dbOrder?.storeId) {
        TrackingGateway.emitStoreOrderEvent(dbOrder.storeId, {
          orderId,
          type: requestType,
          returnStatus,
        });
        const vendorId =
          dbOrder.store?.vendorId ||
          (await prisma.vendor.findFirst({ where: { storeId: dbOrder.storeId }, select: { id: true } }))?.id;
        if (vendorId) {
          await this.vendorNotificationService.createNotification({
            vendorId,
            title:
              requestType === 'EXCHANGE'
                ? `Size Exchange Requested #${orderId}`
                : `Return Requested #${orderId}`,
            message: `${returnStatus}`,
            type: 'order',
            orderId,
          });
        }
      }
    } catch {
      // offline fallback
    }

    return updated;
  }

  static clearUserCache(userIds: string[]): void {
    for (const id of userIds) {
      if (id) {
        OrderService.localOrders.delete(id);
      }
    }
  }
}
