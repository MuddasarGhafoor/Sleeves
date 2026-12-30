const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

/**
 * The rules, encryption and formats are the website's own files, in ../lib. A few things in there
 * need a browser; the phone has its own version of those, in src/device.
 */
const shared = path.resolve(__dirname, "../lib");
const device = (name) => path.join(__dirname, "src/device", name);

const config = getDefaultConfig(__dirname);
config.watchFolders = [...(config.watchFolders ?? []), shared];

const isShared = (file) => file.startsWith(shared + path.sep);

config.resolver.resolveRequest = (context, name, platform) => {
  if (platform !== "web" && name === "hash-wasm") return { type: "sourceFile", filePath: device("argon2.ts") };
  if (name.startsWith("@/lib/")) {
    return context.resolveRequest(context, path.join(shared, name.slice("@/lib/".length)), platform);
  }
  if (name.startsWith("~/")) return context.resolveRequest(context, path.join(__dirname, "src", name.slice(2)), platform);
  if (isShared(context.originModulePath)) {
    if (name === "./inflate.ts") return { type: "sourceFile", filePath: device("inflate.ts") };
    // Its libraries come from this folder, never from the website's.
    if (!name.startsWith(".")) return context.resolveRequest({ ...context, originModulePath: path.join(__dirname, "package.json") }, name, platform);
  }
  return context.resolveRequest(context, name, platform);
};

module.exports = config;
