const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// Разрешаем Metro следить за изменениями в соседнем пакете chat-core
config.watchFolders = [path.resolve(workspaceRoot, "packages/chat-core")];

// Алиас для @chat/core
config.resolver.extraNodeModules = {
  "@chat/core": path.resolve(workspaceRoot, "packages/chat-core/src/index.ts"),
};

module.exports = config;
