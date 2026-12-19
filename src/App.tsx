/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ProjectEstimationCalculator } from '@/src/components/ProjectEstimationCalculator';
import { Toaster } from '@/src/components/ui/toaster';

export default function App() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <ProjectEstimationCalculator />
      <Toaster />
    </main>
  );
}
