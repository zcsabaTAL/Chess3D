import { chooseBestMove } from './ChessAI.ts';
import type { AIWorkerRequest, AIWorkerResponse } from './types.ts';

interface WorkerScopeLike {
  onmessage: ((event: MessageEvent<AIWorkerRequest>) => void) | null;
  postMessage(message: AIWorkerResponse): void;
}

const workerScope = globalThis as unknown as WorkerScopeLike;

workerScope.onmessage = (event: MessageEvent<AIWorkerRequest>) => {
  const { requestId, fen, difficulty } = event.data;
  try {
    const move = chooseBestMove(fen, difficulty);
    const response: AIWorkerResponse = {
      requestId,
      move,
    };
    workerScope.postMessage(response);
  } catch (err) {
    const response: AIWorkerResponse = {
      requestId,
      move: null,
      error: err instanceof Error ? err.message : 'AI worker failed.',
    };
    workerScope.postMessage(response);
  }
};
