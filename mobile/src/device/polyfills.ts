/** Small things that browsers have and phones may not. Must run before anything else. */

if (typeof URL.canParse !== "function") {
  URL.canParse = (url: string | URL, base?: string | URL) => {
    try {
      return Boolean(new URL(url, base).href);
    } catch {
      return false;
    }
  };
}

if (typeof Array.prototype.toSpliced !== "function") {
  Object.defineProperty(Array.prototype, "toSpliced", {
    value(this: unknown[], ...args: [number, number, ...unknown[]]) {
      const copy = [...this];
      copy.splice(...args);
      return copy;
    },
  });
}
