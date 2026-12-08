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

import type { ComponentProps } from 'react';
import { vi } from 'vitest';
import { installCanvasRecorder, stubResizeObserver } from '@/src/app/testing/renderHarness';
import GenomeViewer from '../GenomeViewer';

const noop = () => {};

export function installViewerDom() {
  installCanvasRecorder();
  stubResizeObserver();
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);
}

export function viewerElement(props: Pick<ComponentProps<typeof GenomeViewer>, 'records'> & Partial<ComponentProps<typeof GenomeViewer>>) {
  return <GenomeViewer consensus={props.records[0]?.sequence ?? ''}
    showAnnotations={false} showTranslation={false} showTracks={false} showConservation={false}
    dragMode="pan" activeSelection={null} onSelectionChange={noop} onClearSelection={noop}
    onExportFasta={noop} onAddAnnotation={noop} searchResults={[]} currentSearchIdx={-1}
    comparisonMenu={null} {...props} />;
}
