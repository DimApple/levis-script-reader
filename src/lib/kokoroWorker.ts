import {
  formatKokoroError,
  loadKokoroModel,
  synthesizeKokoroWav,
} from './kokoroRuntime';

interface WorkerScope {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<WorkerRequest>) => void
  ): void;
}

type WorkerRequest =
  | { type: 'init' }
  | {
      type: 'synthesize';
      id: number;
      text: string;
      voice: string;
      speed: number;
    };

const workerScope = self as unknown as WorkerScope;
workerScope.postMessage({ type: 'booted' });

workerScope.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;

  if (data.type === 'init') {
    void loadKokoroModel((percent, statusText) => {
      workerScope.postMessage({ type: 'progress', percent, statusText });
    })
      .then(() => {
        workerScope.postMessage({ type: 'ready' });
      })
      .catch((err: unknown) => {
        workerScope.postMessage({
          type: 'error',
          message: formatKokoroError(err),
        });
      });
    return;
  }

  if (data.type === 'synthesize') {
    const { id, text, voice, speed } = data;
    void (async () => {
      try {
        const wavBuffer = await synthesizeKokoroWav(
          text,
          voice,
          speed,
          (percent, statusText) => {
            workerScope.postMessage({ type: 'progress', percent, statusText });
          }
        );
        workerScope.postMessage({ type: 'ready' });
        workerScope.postMessage({ type: 'audio', id, wavBuffer }, [wavBuffer]);
      } catch (err: unknown) {
        workerScope.postMessage({
          type: 'error',
          id,
          message: formatKokoroError(err),
        });
      }
    })();
  }
});
