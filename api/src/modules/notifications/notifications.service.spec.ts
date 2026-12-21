import { IsNull, type Repository } from 'typeorm';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import type { RealtimeGateway } from '../realtime/realtime.gateway.js';
import type { Notification } from './entities/notification.entity.js';
import { NotificationsService } from './notifications.service.js';

const makeNotification = (overrides: Partial<Notification> = {}): Notification =>
  ({
    id: 'note-1',
    userId: 'user-1',
    type: 'booking.confirmed',
    title: 'Your booking is confirmed',
    body: null,
    link: null,
    readAt: null,
    ...overrides,
  }) as Notification;

const page = (values: Partial<PaginationQueryDto>) =>
  Object.assign(new PaginationQueryDto(), values);

describe('NotificationsService', () => {
  let notifications: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    findAndCount: ReturnType<typeof vi.fn>;
    countBy: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  let realtime: { emitToUsers: ReturnType<typeof vi.fn> };
  let service: NotificationsService;

  beforeEach(() => {
    notifications = {
      create: vi.fn((data: Partial<Notification>) => data),
      save: vi.fn(async (data: Partial<Notification>) => makeNotification(data)),
      findAndCount: vi.fn().mockResolvedValue([[makeNotification()], 1]),
      countBy: vi.fn().mockResolvedValue(1),
      update: vi.fn(),
    };
    realtime = { emitToUsers: vi.fn() };
    service = new NotificationsService(
      notifications as unknown as Repository<Notification>,
      realtime as unknown as RealtimeGateway,
    );
  });

  describe('notify', () => {
    it('saves the notification and sends it live to that user only', async () => {
      await service.notify('user-1', { type: 'order.paid', title: 'Payment received' });
      const saved = await notifications.save.mock.results[0].value;
      expect(realtime.emitToUsers).toHaveBeenCalledWith(['user-1'], 'notification', saved);
      expect(saved).toMatchObject({ userId: 'user-1', title: 'Payment received' });
    });

    it('stores missing body and link as null', async () => {
      await service.notify('user-1', { type: 'order.paid', title: 'Payment received' });
      expect(notifications.create).toHaveBeenCalledWith(
        expect.objectContaining({ body: null, link: null }),
      );
    });

    it('cuts the title to 120 and the body to 300 characters', async () => {
      await service.notify('user-1', {
        type: 'chat.message',
        title: 'a'.repeat(200),
        body: 'b'.repeat(500),
        link: '/chat/1',
      });
      const created = notifications.create.mock.calls[0][0];
      expect(created.title).toHaveLength(120);
      expect(created.body).toHaveLength(300);
      expect(created.link).toBe('/chat/1');
    });

    it('does not send anything live if saving fails', async () => {
      notifications.save.mockRejectedValue(new Error('database down'));
      await expect(service.notify('user-1', { type: 'x', title: 'y' })).rejects.toThrow();
      expect(realtime.emitToUsers).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it("asks only for the user's own notifications, newest first, one page at a time", async () => {
      await service.list('user-1', page({ page: 3, limit: 10 }));
      expect(notifications.findAndCount).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        order: { createdAt: 'DESC' },
        skip: 20,
        take: 10,
      });
    });

    it("counts only the user's own unread notifications", async () => {
      notifications.countBy.mockResolvedValue(4);
      const result = await service.list('user-1', page({}));
      expect(notifications.countBy).toHaveBeenCalledWith({ userId: 'user-1', readAt: IsNull() });
      expect(result.unread).toBe(4);
    });

    it('returns the rows with page details', async () => {
      notifications.findAndCount.mockResolvedValue([[makeNotification()], 25]);
      const result = await service.list('user-1', page({ page: 1, limit: 10 }));
      expect(result.data).toHaveLength(1);
      expect(result.meta).toEqual({ page: 1, limit: 10, total: 25, totalPages: 3 });
    });
  });

  describe('markRead', () => {
    it("marks only the user's own unread notification", async () => {
      await service.markRead('user-1', 'note-1');
      expect(notifications.update).toHaveBeenCalledWith(
        { id: 'note-1', userId: 'user-1', readAt: IsNull() },
        { readAt: expect.any(Date) },
      );
    });
  });

  describe('markAllRead', () => {
    it("marks every unread notification of that user and nobody else's", async () => {
      await service.markAllRead('user-1');
      expect(notifications.update).toHaveBeenCalledWith(
        { userId: 'user-1', readAt: IsNull() },
        { readAt: expect.any(Date) },
      );
    });
  });
});
