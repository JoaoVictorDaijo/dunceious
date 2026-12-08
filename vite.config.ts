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

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import path from "path";
import { defineConfig } from "vite";
import { legalNotices } from "./scripts/legal-notices.mjs";

const ROOT = fileURLToPath(new URL(".", import.meta.url));

// Per-file floors sit below what the tests reach, so a file can grow
// without tests written only to feed the number: 90 lines / 80 branches
// where it computes or shows a biological result or sends data out,
// 80 / 70 for interface state. The lower floors on the large hooks and
// the workbench are what their tests reached when first measured. A PR
// may lower a floor when it says why. Global floors still cover every
// included file, including those with an individual floor.
const COVERAGE_THRESHOLDS = {
  lines: 95,
  branches: 87,
  functions: 94,
  statements: 93,
  "src/app/viewer/cds.ts": {
    lines: 90,
    branches: 80,
    functions: 90,
    statements: 90,
  },
  "src/app/viewer/coordinates.ts": {
    lines: 90,
    branches: 80,
    functions: 90,
    statements: 84,
  },
  "src/app/viewer/colors.ts": {
    lines: 80,
    branches: 70,
    functions: 80,
    statements: 80,
  },
  "src/app/viewer/annotationPresentation.ts": {
    lines: 90,
    branches: 80,
    functions: 88,
    statements: 90,
  },
  "src/app/lib/ebiClient.ts": {
    lines: 90,
    branches: 80,
    functions: 90,
    statements: 90,
  },
  // A file split into helpers keeps its gate: each glob is measured over its matched files together.
  "src/app/hooks/{useBioWorker,bioResponseCommit}.ts": {
    lines: 90,
    branches: 70,
    functions: 97,
    statements: 89,
  },
  "src/app/hooks/useSearchWorker.ts": {
    lines: 67,
    branches: 45,
    functions: 80,
    statements: 64,
  },
  "src/app/hooks/useRemoteAlignment.ts": {
    lines: 80,
    branches: 70,
    functions: 80,
    statements: 80,
  },
  "src/app/{App.tsx,workbench/**}": {
    lines: 85,
    branches: 70,
    functions: 70,
    statements: 80,
  },
  "src/app/hooks/{useFileHandlers.ts,fileHandlers/**}": {
    lines: 77,
    branches: 53,
    functions: 77,
    statements: 73,
  },
  "src/app/hooks/useFeatureManager.ts": {
    lines: 90,
    branches: 80,
    functions: 90,
    statements: 90,
  },
  "src/app/hooks/useHubState.ts": {
    lines: 80,
    branches: 70,
    functions: 80,
    statements: 80,
  },
};

export default defineConfig(() => {
  // Single source of truth for the app version: read from package.json and
  // injected as the `__APP_VERSION__` global so every UI/provenance string reads
  // one value. Applies to the build and (via this shared config) the tests.
  // Bump with `pnpm version:patch` (or minor/major).
  const pkg = JSON.parse(
    readFileSync(path.resolve(ROOT, "package.json"), "utf-8"),
  ) as { version: string };
  const notices = legalNotices({ root: ROOT });
  return {
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    // Supported browsers are Chrome/Edge 111+, Firefox 128+ and Safari 16.4+ (Tailwind 4; see
    // docs/tailwind-4-migration.md). cssTarget sits at the oldest engines with cascade layers,
    // which Tailwind's output cannot do without, so the minifier lowers range media queries
    // and static colours and those engines keep media-query responsiveness.
    build: {
      target: ['es2020', 'chrome111', 'edge111', 'firefox128', 'safari16.4'],
      cssTarget: ['chrome99', 'edge99', 'firefox97', 'safari15.4'],
    },
    server: {
      port: 3000,
      host: "0.0.0.0",
    },
    plugins: [react(), notices.main],
    worker: {
      plugins: () => [notices.worker],
    },
    resolve: {
      alias: {
        "@": path.resolve(ROOT, "."),
      },
    },
    test: {
      environment: "node",
      // Stops a run on any Node but devEngines.runtime, which pnpm provides.
      globalSetup: ["./scripts/assert-pinned-node.mjs"],
      // Whole-app and whole-showroom UI tests take 3–6 s when CI workers share the
      // CPU, past Vitest's 5 s default; 15 s still fails a hung test quickly.
      testTimeout: 15_000,
      exclude: [
        "perf/**",
        "e2e/**",
        "bench/**",
        "**/node_modules/**",
      ],
      coverage: {
        provider: "v8" as const,
        include: [
          "src/core/**",
          "src/workers/handlers/**",
          "src/app/recordRemoval.ts",
          "src/app/viewer/layout.ts",
          "src/app/logic/**",
          "src/domain/**",
          "src/app/viewer/cds.ts",
          "src/app/viewer/coordinates.ts",
          "src/app/viewer/colors.ts",
          "src/app/viewer/annotationPresentation.ts",
          "src/app/lib/ebiClient.ts",
          "src/app/hooks/useBioWorker.ts",
          "src/app/hooks/bioResponseCommit.ts",
          "src/app/hooks/useSearchWorker.ts",
          "src/app/hooks/useRemoteAlignment.ts",
          "src/app/App.tsx",
          "src/app/workbench/**",
          "src/app/hooks/useFileHandlers.ts",
          "src/app/hooks/fileHandlers/**",
          "src/app/hooks/useFeatureManager.ts",
          "src/app/hooks/useHubState.ts",
        ],
        exclude: [
          "**/__tests__/**",
          "**/*.test.ts",
          "**/index.ts",
          "**/types.ts",
        ],
        reporter: ["text", "text-summary", "json-summary"],
        thresholds: COVERAGE_THRESHOLDS,
      },
    },
  };
});
