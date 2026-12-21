"use client";

import { useEffect, useSyncExternalStore } from "react";
import { registerOfflineServiceWorker } from "@/lib/offline/registerSw";

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot(): boolean {
  return navigator.onLine;
}

function getServerOnlineSnapshot(): boolean {
  return true;
}

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    getServerOnlineSnapshot,
  );
}

export default function OfflineProvider() {
  useEffect(() => {
    void registerOfflineServiceWorker();
  }, []);

  return null;
}
