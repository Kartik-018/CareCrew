import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/index';

type Events = { alert: { id: string }; other: number };

describe('EventBus', () => {
  it('delivers to every handler of that event only, until unsubscribed', async () => {
    const bus = new EventBus<Events>(() => undefined);
    const alert = vi.fn();
    const other = vi.fn();
    const stop = bus.on('alert', alert);
    bus.on('other', other);
    await bus.emit('alert', { id: 'a1' });
    stop();
    await bus.emit('alert', { id: 'a2' });
    expect(alert.mock.calls).toEqual([[{ id: 'a1' }]]);
    expect(other).not.toHaveBeenCalled();
  });

  it('reports a failing handler and still runs the others', async () => {
    const onError = vi.fn();
    const bus = new EventBus<Events>(onError);
    const second = vi.fn();
    bus.on('alert', () => {
      throw new Error('broken');
    });
    bus.on('alert', second);
    await expect(bus.emit('alert', { id: 'a1' })).resolves.toBeUndefined();
    expect(second).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith(expect.any(Error), 'alert');
  });
});
