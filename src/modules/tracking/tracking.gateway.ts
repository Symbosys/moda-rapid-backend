import { Server as SocketIOServer, Socket } from 'socket.io';
import { logger } from '../../common/utils/logger';

export class TrackingGateway {
  private static io: SocketIOServer | null = null;
  private static partnerLastSeen: Map<string, number> = new Map();

  static initialize(ioInstance: SocketIOServer): void {
    this.io = ioInstance;

    this.io.on('connection', (socket: Socket) => {
      logger.info(`WebSocket Client connected: ${socket.id}`);

      // Client joins an order room to receive real-time updates
      socket.on('join_order_tracking', (data: { orderId: string }) => {
        if (data && data.orderId) {
          const room = `order:${data.orderId}`;
          socket.join(room);
          logger.info(`Socket ${socket.id} joined room ${room}`);
          socket.emit('tracking_joined', { room, connected: true });
        }
      });

      // Rider joins personal partner room to receive live dispatch pings
      socket.on('join_partner_room', (data: { partnerId?: string }) => {
        const partnerId = data?.partnerId?.trim();
        if (!partnerId) return;
        const room = `partner:${partnerId}`;
        socket.join(room);
        this.touchPartnerHeartbeat(partnerId);
        socket.emit('partner_room_joined', { room, connected: true });
      });

      // Rider heartbeat ping to stay marked freshly online for smart dispatch
      socket.on('partner:heartbeat', (data: { partnerId?: string }) => {
        const partnerId = data?.partnerId?.trim();
        if (!partnerId) return;
        this.touchPartnerHeartbeat(partnerId);
      });

      // Vendor joins store room to receive live new orders and rider status updates
      socket.on('join_store_room', (data: { storeId?: string }) => {
        const storeId = data?.storeId?.trim();
        if (!storeId) return;
        const room = `store:${storeId}`;
        socket.join(room);
        socket.emit('store_room_joined', { room, connected: true });
      });

      // Rider streams live GPS coordinates for an active order
      socket.on(
        'partner:location_update',
        (data: {
          orderId?: string;
          partnerId?: string;
          latitude?: number;
          longitude?: number;
          bearing?: number;
          timestamp?: string;
        }) => {
          const partnerId = data?.partnerId?.trim();
          if (partnerId) {
            this.touchPartnerHeartbeat(partnerId);
          }
          const orderId = data?.orderId?.trim();
          if (
            !orderId ||
            typeof data.latitude !== 'number' ||
            typeof data.longitude !== 'number'
          ) {
            return;
          }
          socket.to(`order:${orderId}`).emit('partner:location_update', {
            orderId,
            latitude: data.latitude,
            longitude: data.longitude,
            bearing: data.bearing ?? 0,
            timestamp: data.timestamp || new Date().toISOString(),
          });
        }
      );

      socket.on('disconnect', () => {
        logger.info(`WebSocket Client disconnected: ${socket.id}`);
      });
    });
  }

  static touchPartnerHeartbeat(partnerId: string): void {
    const cleanId = partnerId.trim();
    if (!cleanId) return;
    this.partnerLastSeen.set(cleanId, Date.now());
  }

  static getPartnerLastSeen(partnerId: string): number | null {
    return this.partnerLastSeen.get(partnerId.trim()) ?? null;
  }

  static isPartnerSocketOnline(partnerId: string): boolean {
    if (!this.io) return false;
    const room = this.io.sockets.adapter.rooms.get(`partner:${partnerId.trim()}`);
    return Boolean(room && room.size > 0);
  }

  static emitOrderStatusUpdate(orderId: string, status: string, stepIndex: number): void {
    if (!this.io) return;
    const room = `order:${orderId}`;
    this.io.to(room).emit('order:status_update', {
      orderId,
      status,
      stepIndex,
      timestamp: new Date().toISOString(),
    });
  }

  static emitRiderLocation(orderId: string, latitude: number, longitude: number, bearing = 0): void {
    if (!this.io) return;
    const room = `order:${orderId}`;
    this.io.to(room).emit('partner:location_update', {
      orderId,
      latitude,
      longitude,
      bearing,
      timestamp: new Date().toISOString(),
    });
  }

  static emitDispatchOffer(partnerId: string, payload: Record<string, unknown>): void {
    if (!this.io) return;
    this.io.to(`partner:${partnerId}`).emit('delivery:new_request', {
      ...payload,
      timestamp: new Date().toISOString(),
    });
  }

  static emitDispatchOfferClaimed(
    partnerIds: string[],
    orderId: string,
    claimedByPartnerId?: string
  ): void {
    if (!this.io || partnerIds.length === 0) return;
    const payload = {
      orderId,
      status: claimedByPartnerId ? 'CLAIMED' : 'CANCELLED',
      claimedByPartnerId: claimedByPartnerId || null,
      timestamp: new Date().toISOString(),
    };
    for (const partnerId of partnerIds) {
      if (!partnerId || partnerId === claimedByPartnerId) continue;
      this.io.to(`partner:${partnerId}`).emit('delivery:request_claimed', payload);
    }
  }

  static emitDispatchOfferExpired(partnerIds: string[], orderId: string): void {
    if (!this.io || partnerIds.length === 0) return;
    const payload = {
      orderId,
      status: 'EXPIRED',
      timestamp: new Date().toISOString(),
    };
    for (const partnerId of partnerIds) {
      if (!partnerId) continue;
      this.io.to(`partner:${partnerId}`).emit('delivery:request_expired', payload);
    }
  }

  static emitStoreOrderEvent(storeId: string, payload: Record<string, unknown>): void {
    if (!this.io || !storeId) return;
    this.io.to(`store:${storeId}`).emit('store:order_update', {
      storeId,
      ...payload,
      timestamp: new Date().toISOString(),
    });
  }
}
