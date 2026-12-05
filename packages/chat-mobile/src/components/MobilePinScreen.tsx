// src/components/MobilePinScreen.tsx
import React, { useState } from "react";
import {
  SafeAreaView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { pinScreenStyles as styles } from "../styles/pinScreen.styles";

interface MobilePinScreenProps {
  isFirstSetup: boolean;
  onSubmitPin: (pin?: string) => Promise<string | null>;
}

export const MobilePinScreen: React.FC<MobilePinScreenProps> = ({
  isFirstSetup,
  onSubmitPin,
}) => {
  const { t } = useTranslation();
  const [mode, setMode] = useState<"custom" | "auto">("custom");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isAuto = isFirstSetup && mode === "auto";

  const handlePress = async () => {
    setSubmitting(true);
    setError(null);
    const err = await onSubmitPin(isAuto ? undefined : pin);
    if (err) setError(err);
    setSubmitting(false);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>
          🔒{" "}
          {isFirstSetup
            ? t("encryption.setupTitle")
            : t("encryption.unlockTitle")}
        </Text>
        <Text style={styles.desc}>
          {isFirstSetup
            ? t("encryption.setupDescription")
            : t("encryption.unlockDescription")}
        </Text>

        {isFirstSetup && (
          <View>
            <TouchableOpacity
              style={styles.radioRow}
              onPress={() => setMode("custom")}
            >
              <Text>{mode === "custom" ? "🔘" : "⚪"}</Text>
              <Text style={styles.radioText}>
                {t("encryption.setupModeCustom")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.radioRow}
              onPress={() => setMode("auto")}
            >
              <Text>{mode === "auto" ? "🔘" : "⚪"}</Text>
              <Text style={styles.radioText}>
                {t("encryption.setupModeAuto")}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {!isAuto && (
          <TextInput
            style={styles.input}
            secureTextEntry
            value={pin}
            editable={!submitting}
            onChangeText={setPin}
            placeholder={t("encryption.pinPlaceholder")}
          />
        )}

        {error && <Text style={styles.error}>{error}</Text>}

        <TouchableOpacity
          style={[
            styles.button,
            (submitting || (!isAuto && pin.length < 4)) &&
              styles.buttonDisabled,
          ]}
          disabled={submitting || (!isAuto && pin.length < 4)}
          onPress={handlePress}
        >
          <Text style={styles.buttonText}>
            {isAuto
              ? t("encryption.autoSetupButton")
              : t("encryption.confirmPin")}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};
