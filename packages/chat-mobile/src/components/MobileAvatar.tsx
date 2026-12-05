import React from "react";
import { Text, View } from "react-native";
import { chatListStyles as styles } from "../styles/chatList.styles";

interface MobileAvatarProps {
  title: string;
  isOnline?: boolean;
}

export const MobileAvatar: React.FC<MobileAvatarProps> = ({
  title,
  isOnline,
}) => {
  const initials = title.slice(0, 2).toUpperCase();

  return (
    <View style={styles.avatarWrap}>
      <View style={styles.avatarCircle}>
        <Text style={styles.avatarText}>{initials}</Text>
      </View>
      {isOnline && <View style={styles.onlineDot} />}
    </View>
  );
};
