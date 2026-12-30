// First, before anything uses encryption.
import "./src/device/setup";
import { registerRootComponent } from "expo";
// The background work has to be known before Android starts it, also without a screen.
import "./src/background";
import { Platform } from "react-native";
import { App } from "./src/app";

registerRootComponent(App);

if (__DEV__ && Platform.OS !== "web") setTimeout(() => void import("./src/device/self-check").then((check) => check.checkEncryption()), 3000);
