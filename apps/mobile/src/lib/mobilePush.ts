import type { MobileRegistration } from "@avenire/contracts";
import Constants from "expo-constants";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { apiUrl, getCookieHeader } from "../state/auth";
import { loadNotifications, type Notifications } from "./notifications";

export async function syncDevice(n: Notifications) {
  const p = await n.getPermissionsAsync();
  const allowed =
    p.granted ||
    p.ios?.status === n.IosAuthorizationStatus.PROVISIONAL ||
    p.ios?.status === n.IosAuthorizationStatus.EPHEMERAL;
  if (allowed && Platform.OS === "android")
    await n.setNotificationChannelAsync("default", {
      name: "Avenire",
      importance: n.AndroidImportance.DEFAULT,
    });
  const headers = await getCookieHeader();
  if (!headers.Cookie) return;
  const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
  const registration: MobileRegistration = {
    token: allowed ? (await n.getExpoPushTokenAsync({ projectId })).data : null,
  };
  const response = await fetch(apiUrl + "/api/mobile/notifications", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(registration),
  });
  if (!response.ok) throw new Error("Could not update notification delivery.");
}

export function useMobilePush(enabled: boolean) {
  useEffect(() => {
    const n = loadNotifications();
    if (!enabled || !n) return;
    n.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const register = () => {
      clearTimeout(retry);
      void syncDevice(n).catch(() => {
        if (active) retry = setTimeout(register, 60000);
      });
    };
    register();
    const state = AppState.addEventListener("change", (value) => {
      if (value === "active") register();
    });
    const rotated = n.addPushTokenListener(register);
    return () => {
      active = false;
      clearTimeout(retry);
      rotated.remove();
      state.remove();
    };
  }, [enabled]);
}

export function notificationUrl(data: Record<string, unknown> = {}) {
  const path = data.path;
  return typeof path === "string" && /^(tasks|(?:tasks|chat)\/[a-zA-Z0-9_-]+)$/.test(path)
    ? "avenire://" + path
    : undefined;
}
