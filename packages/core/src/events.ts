export type EventMap = Record<string, unknown>;
type Handler<T> = (payload: T) => void | Promise<void>;

/**
 * Typed in-process events. A failing handler is reported and never stops the others,
 * so a broken screen update cannot block a safety alert.
 */
export class EventBus<Events extends EventMap> {
  readonly #handlers = new Map<keyof Events, Set<Handler<never>>>();
  readonly #onError: (error: unknown, event: keyof Events) => void;

  constructor(onError: (error: unknown, event: keyof Events) => void) {
    this.#onError = onError;
  }

  on<K extends keyof Events>(event: K, handler: Handler<Events[K]>): () => void {
    const handlers = this.#handlers.get(event) ?? new Set<Handler<never>>();
    handlers.add(handler);
    this.#handlers.set(event, handlers);
    return () => void handlers.delete(handler);
  }

  async emit<K extends keyof Events>(event: K, payload: Events[K]): Promise<void> {
    const handlers = [...(this.#handlers.get(event) ?? [])] as Handler<Events[K]>[];
    await Promise.all(
      handlers.map(async (handler) => {
        try {
          await handler(payload);
        } catch (error) {
          this.#onError(error, event);
        }
      }),
    );
  }
}
