import React, { useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import { useTranslation } from "react-i18next";
import { authStyles } from "../styles/auth.styles";

WebBrowser.maybeCompleteAuthSession();

interface KeycloakAuthScreenProps {
  keycloakIssuer: string; // например: https://your-domain/auth/realms/chat
  clientId: string; // например: chat-mobile-client
  onSuccess: (tokens: { accessToken: string; refreshToken?: string }) => void;
}

export const KeycloakAuthScreen: React.FC<KeycloakAuthScreenProps> = ({
  keycloakIssuer,
  clientId,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const discovery = AuthSession.useAutoDiscovery(keycloakIssuer);
  const redirectUri = AuthSession.makeRedirectUri({ scheme: "chatmobile" });

  const startAuthFlow = async (isRegister: boolean) => {
    if (!discovery) return;
    setError(null);
    setLoading(true);

    try {
      const request = new AuthSession.AuthRequest({
        clientId,
        redirectUri,
        scopes: ["openid", "profile", "email", "offline_access"],
        usePKCE: true,
        ...(isRegister
          ? {
              prompt: "create" as AuthSession.Prompt,
              extraParams: { kc_action: "register" },
            }
          : {}),
      });

      const result = await request.promptAsync(discovery);
      if (result.type !== "success" || !result.params.code) {
        setLoading(false);
        return;
      }

      const tokenRes = await AuthSession.exchangeCodeAsync(
        {
          clientId,
          code: result.params.code,
          redirectUri,
          extraParams: { code_verifier: request.codeVerifier || "" },
        },
        discovery,
      );

      onSuccess({
        accessToken: tokenRes.accessToken,
        refreshToken: tokenRes.refreshToken,
      });
    } catch (e: any) {
      setError(e.message || t("common.error"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={authStyles.container}>
      <View style={authStyles.card}>
        <Text style={authStyles.title}>{t("auth.welcomeTitle")}</Text>
        <Text style={authStyles.subtitle}>{t("auth.welcomeSubtitle")}</Text>

        {error && <Text style={authStyles.errorText}>{error}</Text>}

        {loading || !discovery ? (
          <ActivityIndicator size="large" color="#2563eb" />
        ) : (
          <>
            <TouchableOpacity
              style={authStyles.primaryButton}
              onPress={() => startAuthFlow(false)}
            >
              <Text style={authStyles.primaryButtonText}>
                {t("auth.loginButton")}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={authStyles.secondaryButton}
              onPress={() => startAuthFlow(true)}
            >
              <Text style={authStyles.secondaryButtonText}>
                {t("auth.registerButton")}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
};
