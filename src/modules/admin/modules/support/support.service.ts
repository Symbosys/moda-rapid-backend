import { prisma } from '../../../../config/database';
import { NotFoundError } from '../../../../common/errors/app-error';

export class AdminSupportService {
  async listSessions() {
    const sessions = await prisma.supportSession.findMany({
      orderBy: { updatedAt: 'desc' },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });

    return sessions.map((s) => ({
      id: s.id,
      ticketCode: s.ticketCode,
      actorType: s.actorType as 'CUSTOMER' | 'VENDOR' | 'RIDER',
      actorName: s.actorName,
      subject: s.subject,
      orderNumber: s.orderNumber || undefined,
      status: s.status as 'OPEN' | 'IN_PROGRESS' | 'RESOLVED',
      updatedAt: s.updatedAt.toISOString(),
      messages: s.messages.map((m) => ({
        id: m.id,
        sender: m.sender as 'ADMIN' | 'USER',
        text: m.text,
        timestamp: m.createdAt.toISOString(),
      })),
    }));
  }

  async replyToSession(sessionId: string, text: string) {
    const session = await prisma.supportSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundError('Support session not found');

    const [message] = await prisma.$transaction([
      prisma.supportSessionMessage.create({
        data: { sessionId, sender: 'ADMIN', text },
      }),
      prisma.supportSession.update({
        where: { id: sessionId },
        data: {
          status: session.status === 'OPEN' ? 'IN_PROGRESS' : session.status,
        },
      }),
    ]);

    return {
      id: message.id,
      sender: 'ADMIN' as const,
      text: message.text,
      timestamp: message.createdAt.toISOString(),
    };
  }

  async updateStatus(sessionId: string, status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED') {
    const session = await prisma.supportSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundError('Support session not found');

    const updated = await prisma.supportSession.update({
      where: { id: sessionId },
      data: { status },
    });

    return { id: updated.id, status: updated.status };
  }
}
