import React from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Banner } from '@astryxdesign/core/Banner';
import { HStack } from '@astryxdesign/core/HStack';
import { Button } from '@astryxdesign/core/Button';

/**
 * A new version of the app is ready. Asks instead of reloading on its own, so
 * an update never interrupts someone mid-scan.
 */
export default function UpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;
  return (
    <Banner
      status="info"
      title="Update available: a new version of the tracker is ready. Scans are saved, so update between scans."
      endContent={
        <HStack gap={2}>
          <Button label="Later" variant="ghost" size="sm" onClick={() => setNeedRefresh(false)} />
          <Button label="Update now" variant="primary" size="sm" onClick={() => updateServiceWorker(true)} />
        </HStack>
      }
    />
  );
}
