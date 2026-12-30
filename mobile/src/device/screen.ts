import { allowScreenCaptureAsync, preventScreenCaptureAsync } from "expo-screen-capture";

/** No screenshots, and an empty picture in the list of open apps. */
export const hideFromScreenshots = (hidden: boolean) => (hidden ? preventScreenCaptureAsync("private") : allowScreenCaptureAsync("private")).catch(() => {});
