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
});
