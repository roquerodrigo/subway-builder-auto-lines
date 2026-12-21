import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

interface DebuggerTarget {
  readonly type: string;
  readonly url: string;
  readonly webSocketDebuggerUrl: string;
}

interface Discovery {
  readonly port: number;
  readonly token: string;
}

interface RpcReply<Result> {
  readonly error?: string;
  readonly ok: boolean;
  readonly result?: Result;
}

const DATA_DIRECTORY =
  process.env.SB_DATA_DIR ?? join(homedir(), 'Library', 'Application Support', 'metro-maker4');
const DEBUG_PORT = process.env.SB_DEBUG_PORT ?? '9222';

export class GameControl {
  private constructor(private readonly discovery: Discovery) {}

  static connect(): GameControl {
    return new GameControl(
      JSON.parse(readFileSync(join(DATA_DIRECTORY, 'control.json'), 'utf8')) as Discovery,
    );
  }

  async call<Result>(method: string, params: object = {}): Promise<Result> {
    const response = await fetch(`http://127.0.0.1:${this.discovery.port}/rpc`, {
      body: JSON.stringify({
        method,
        params,
      }),
      headers: {
        Authorization: `Bearer ${this.discovery.token}`,
        'Content-Type': 'application/json',
      },
      method: 'POST',
    });
    const reply = (await response.json()) as RpcReply<Result>;
    if (!reply.ok) {
      throw new Error(`${method}: ${reply.error ?? 'failed'}`);
    }

    return reply.result as Result;
  }

  async evaluate<Result>(expression: string): Promise<Result> {
    const targets = (await (
      await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)
    ).json()) as DebuggerTarget[];
    const page =
      targets.find((target) => target.type === 'page' && target.url.includes('index.html')) ??
      targets.find((target) => target.type === 'page');
    if (page === undefined) {
      throw new Error('no renderer page to evaluate in');
    }
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve) => {
      socket.addEventListener('open', resolve, { once: true });
    });
    const reply = await new Promise<{
      result?: { exceptionDetails?: unknown; result?: { value?: unknown } };
    }>((resolve) => {
      socket.addEventListener('message', (event) => {
        const message = JSON.parse(String(event.data)) as { id?: number };
        if (message.id === 1) {
          resolve(message as never);
        }
      });
      socket.send(
        JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: {
            awaitPromise: true,
            expression,
            returnByValue: true,
          },
        }),
      );
    });
    socket.close();
    if (reply.result?.exceptionDetails !== undefined) {
      throw new Error(`evaluation failed: ${JSON.stringify(reply.result.exceptionDetails)}`);
    }

    return reply.result?.result?.value as Result;
  }

  async startGame(cityCode: string): Promise<void> {
    const { controlSession } = await this.call<{ controlSession: string }>('new_game', {
      cityCode,
      mode: 'sandbox',
      yards: false,
    });
    for (let attempt = 0; attempt < 60; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      const status = await this.call<{ controlSession: null | string; ready: boolean }>(
        'get_game_status',
      );
      if (status.ready && status.controlSession === controlSession) {
        return;
      }
    }
    throw new Error('the game did not become ready');
  }
}
