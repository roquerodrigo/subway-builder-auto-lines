import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type { UnknownRecord } from '@/shared/UnknownRecord';

import { isRecord } from '@/shared/UnknownRecord';

interface DebuggerTarget {
  readonly type: string;
  readonly url: string;
  readonly webSocketDebuggerUrl: string;
}

interface Discovery {
  readonly port: number;
  readonly token: string;
}

interface GameStatus {
  readonly controlSession?: unknown;
  readonly ready?: unknown;
}

type Guard<Result> = (value: unknown) => value is Result;

const DATA_DIRECTORY =
  process.env.SB_DATA_DIR ?? join(homedir(), 'Library', 'Application Support', 'metro-maker4');
const DEBUG_PORT = process.env.SB_DEBUG_PORT ?? '9222';

export class GameControl {
  private constructor(private readonly discovery: Discovery) {}

  static connect(): GameControl {
    return new GameControl(
      expectShape(
        'control.json',
        JSON.parse(readFileSync(join(DATA_DIRECTORY, 'control.json'), 'utf8')),
        isDiscovery,
      ),
    );
  }

  async call<Result>(
    method: string,
    isResult: Guard<Result>,
    params: object = {},
  ): Promise<Result> {
    return expectShape(method, await this.request(method, params), isResult);
  }

  async evaluate<Result>(expression: string, isResult: Guard<Result>): Promise<Result> {
    const targets: unknown = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json();
    const pages = (Array.isArray(targets) ? targets : []).filter(isPage);
    const page = pages.find((target) => target.url.includes('index.html')) ?? pages[0];
    if (page === undefined) {
      throw new Error('no renderer page to evaluate in');
    }
    const reply = await evaluateOver(page.webSocketDebuggerUrl, expression);
    if (reply.exceptionDetails !== undefined) {
      throw new Error(`evaluation failed: ${JSON.stringify(reply.exceptionDetails)}`);
    }

    return expectShape(
      'the evaluation',
      isRecord(reply.result) ? reply.result.value : undefined,
      isResult,
    );
  }

  async request(method: string, params: object = {}): Promise<unknown> {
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
    const reply: unknown = await response.json();
    if (!isRecord(reply) || reply.ok !== true) {
      const error = isRecord(reply) && typeof reply.error === 'string' ? reply.error : 'failed';
      throw new Error(`${method}: ${error}`);
    }

    return reply.result;
  }

  async startGame(cityCode: string): Promise<void> {
    const { controlSession } = await this.call('new_game', isNewGame, {
      cityCode,
      mode: 'sandbox',
      yards: false,
    });
    for (let attempt = 0; attempt < 60; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      const status = await this.call('get_game_status', isGameStatus);
      if (status.ready === true && status.controlSession === controlSession) {
        return;
      }
    }
    throw new Error('the game did not become ready');
  }
}

export function isStringList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

async function evaluateOver(debuggerUrl: string, expression: string): Promise<UnknownRecord> {
  const socket = new WebSocket(debuggerUrl);
  await new Promise((resolve) => {
    socket.addEventListener('open', resolve, { once: true });
  });
  const result = await new Promise<unknown>((resolve) => {
    socket.addEventListener('message', (event) => {
      const message: unknown = JSON.parse(String(event.data));
      if (isRecord(message) && message.id === 1) {
        resolve(message.result);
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

  return isRecord(result) ? result : {};
}

function expectShape<Result>(source: string, value: unknown, isResult: Guard<Result>): Result {
  if (!isResult(value)) {
    throw new Error(`${source} has an unexpected shape: ${JSON.stringify(value)}`);
  }

  return value;
}

function isDiscovery(value: unknown): value is Discovery {
  return isRecord(value) && typeof value.port === 'number' && typeof value.token === 'string';
}

function isGameStatus(value: unknown): value is GameStatus {
  return isRecord(value);
}

function isNewGame(value: unknown): value is { readonly controlSession: string } {
  return isRecord(value) && typeof value.controlSession === 'string';
}

function isPage(value: unknown): value is DebuggerTarget {
  return (
    isRecord(value) &&
    value.type === 'page' &&
    typeof value.url === 'string' &&
    typeof value.webSocketDebuggerUrl === 'string'
  );
}
