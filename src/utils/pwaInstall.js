import { useState, useEffect } from 'react';

let deferredPromptEvent = null;
const listeners = new Set();

const notifyListeners = () => {
  listeners.forEach((cb) => {
    try { cb(); } catch {}
  });
};

export const checkIsStandalone = () => {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.matchMedia?.('(display-mode: minimal-ui)')?.matches ||
    window.navigator?.standalone === true
  );
};

export const checkIsIos = () => {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPromptEvent = e;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPromptEvent = null;
    notifyListeners();
  });
}

export function registerAdminServiceWorker() {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => {
        console.warn('Admin Service Worker registration skipped/failed:', err?.message || err);
      });
    });
  }
}

export async function triggerAdminAppInstall() {
  if (checkIsStandalone()) {
    return { status: 'already_installed' };
  }
  if (deferredPromptEvent) {
    try {
      deferredPromptEvent.prompt();
      const choiceResult = await deferredPromptEvent.userChoice;
      if (choiceResult?.outcome === 'accepted') {
        deferredPromptEvent = null;
        notifyListeners();
        return { status: 'accepted' };
      }
      return { status: 'dismissed' };
    } catch (e) {
      return { status: 'error', message: e?.message };
    }
  }
  if (checkIsIos()) {
    return { status: 'ios_instructions' };
  }
  return { status: 'manual_instructions' };
}

export function usePwaInstall() {
  const [, setTick] = useState(0);

  useEffect(() => {
    const onUpdate = () => setTick((t) => t + 1);
    listeners.add(onUpdate);
    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  const isStandalone = checkIsStandalone();
  const isIos = checkIsIos();
  const canNativePrompt = Boolean(deferredPromptEvent);

  return {
    isStandalone,
    isIos,
    canNativePrompt,
    installApp: triggerAdminAppInstall
  };
}
