import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { Platform } from "react-native";

export async function registerForPushNotifications(
  apiRequest: (path: string, opts: RequestInit) => Promise<any>,
) {
  if (!Device.isDevice) return;

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== "granted") return;

  // Получаем Expo Push Token (или нативный FCM/APNs через getDevicePushTokenAsync())
  const tokenData = await Notifications.getExpoPushTokenAsync();

  await apiRequest("/api/users/me/devices", {
    method: "POST",
    body: JSON.stringify({
      pushToken: tokenData.data,
      platform: Platform.OS === "ios" ? "ios" : "android",
    }),
  });
}
