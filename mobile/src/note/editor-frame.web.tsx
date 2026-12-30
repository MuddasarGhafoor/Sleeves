import { useEffect, useImperativeHandle, useRef } from "react";
import { EDITOR_PAGE } from "~/note/editor-page";
import type { FromPage, ToPage } from "../../editor/messages";

export type FrameHandle = { send: (message: ToPage) => void; focus: () => void };

/** The same page in a frame, for looking at the app in a browser while building it. */
export function EditorFrame({ ref, onMessage }: { ref: React.Ref<FrameHandle>; onMessage: (message: FromPage) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const latest = useRef(onMessage);
  useEffect(() => {
    latest.current = onMessage;
  });
  useEffect(() => {
    const listen = (event: MessageEvent) => event.source === frame.current?.contentWindow && latest.current(JSON.parse(event.data));
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);
  useImperativeHandle(ref, () => ({
    send: (message) => frame.current?.contentWindow?.postMessage(JSON.stringify(message), "*"),
    focus: () => frame.current?.contentWindow?.focus(),
  }), []);
  return <iframe ref={frame} title="Note" sandbox="allow-scripts" srcDoc={EDITOR_PAGE} style={{ flex: 1, border: 0, width: "100%", height: "100%" }} />;
}
