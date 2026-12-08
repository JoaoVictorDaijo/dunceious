/*
 * Dunceious
 * Copyright (C) 2026 João Victor Daijo and Murilo Cassiano
 *
 * This file is part of Dunceious.
 *
 * Dunceious is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * Dunceious is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with Dunceious.  If not, see <https://www.gnu.org/licenses/>.
 */

import { afterEach, vi } from 'vitest';
import { act, installCanvasRecorder, render, stubResizeObserver } from '@/src/app/testing/renderHarness';
import { createDeferredWorker } from '@/src/app/testing/deferredWorker';
import { handleBioMessage } from '@/src/workers/handlers/bio';
import { runSearch } from '@/src/workers/handlers/search';
import type { BioWorkerRequest, BioWorkerResponse, SearchWorkerRequest, SearchWorkerResponse } from '@/src/workers/protocol';
import App from '../App';

type Request = BioWorkerRequest | SearchWorkerRequest;
type Response = BioWorkerResponse | SearchWorkerResponse;

class AppWorker extends createDeferredWorker<Request, Response>(
  request => 'mode' in request ? runSearch(request) : handleBioMessage(request),
) {
  override postMessage(request: Request) {
    super.postMessage(request);
    const index = this.requests.length - 1;
    if (this.delivery === 'sync') this.release(index);
    if (this.delivery === 'async') queueMicrotask(() => this.release(index));
  }

  constructor(private delivery: 'sync' | 'async' | 'manual') {
    super();
  }
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

export function mountApp({ delivery = 'sync', size }: {
  delivery?: 'sync' | 'async' | 'manual';
  size?: [width: number, height: number];
} = {}) {
  AppWorker.instances.length = 0;
  vi.stubGlobal('Worker', class extends AppWorker {
    constructor() { super(delivery); }
  });
  stubResizeObserver();
  if (size) {
    installCanvasRecorder();
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(size[0]);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(size[1]);
  }
  const view = render(<App />);
  const worker = AppWorker.instances[0];
  const deliver = (data: BioWorkerResponse) => act(() => worker.onmessage?.(new MessageEvent('message', { data })));
  return { ...view, worker, workers: AppWorker.instances, deliver };
}
