import { useImperativeHandle, useRef, useState } from "react";
import { WebView } from "react-native-webview";
import type { AndroidWebViewProps } from "react-native-webview/lib/WebViewTypes";
import { EDITOR_PAGE } from "~/note/editor-page";
import type { FromPage, ToPage } from "../../editor/messages";

export type FrameHandle = {
  send: (message: ToPage) => void;
  /** Without this, the keyboard doesn't come up when the page puts the cursor somewhere. */
  focus: () => void;
};

type Handle = Pick<WebView, "injectJavaScript" | "requestFocus">;
/** Its own types mix all systems, and those don't fit together. */
const AndroidWebView = WebView as unknown as React.ComponentType<AndroidWebViewProps & { ref?: React.Ref<Handle> }>;

/**
 * The page for writing notes (editor/). It comes from the app itself, has no internet, can't go
 * to another page and keeps nothing.
 */
export function EditorFrame({ ref, onMessage }: { ref: React.Ref<FrameHandle>; onMessage: (message: FromPage) => void }) {
  const web = useRef<Handle>(null);
  /** Android can stop the page to save memory: then a new one starts. */
  const [life, setLife] = useState(0);
  useImperativeHandle(
    ref,
    () => ({
      send: (message) => web.current?.injectJavaScript(`window.receive(${JSON.stringify(message)});true;`),
      focus: () => web.current?.requestFocus(),
    }),
    [],
  );
  return (
    <AndroidWebView
      key={life}
      ref={web}
      source={{ html: EDITOR_PAGE }}
      onMessage={({ nativeEvent }) => onMessage(JSON.parse(nativeEvent.data) as FromPage)}
      onRenderProcessGone={() => setLife((count) => count + 1)}
      originWhitelist={["about:*"]}
      // The first page only.
      onShouldStartLoadWithRequest={({ url }) => url.startsWith("about:")}
      setSupportMultipleWindows={false}
      javaScriptCanOpenWindowsAutomatically={false}
      allowFileAccess={false}
      domStorageEnabled={false}
      cacheEnabled={false}
      saveFormDataDisabled
      mixedContentMode="never"
      // Not `incognito`: on Android that signs the whole app out.
      thirdPartyCookiesEnabled={false}
      // The app gives the size of the letters itself.
      textZoom={100}
      setBuiltInZoomControls={false}
      overScrollMode="never"
      style={{ flex: 1, backgroundColor: "transparent" }}
    />
  );
}
