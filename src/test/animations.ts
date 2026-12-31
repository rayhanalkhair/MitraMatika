/**
 * jsdom runs no transitions. This gives every element one that lasts until `finish` is called, so a
 * test can look at what is closing. `restore` takes it away again.
 */
export function holdAnimations() {
  const original = Object.getOwnPropertyDescriptor(Element.prototype, "getAnimations");
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  Object.defineProperty(Element.prototype, "getAnimations", {
    configurable: true,
    value: () => [{ finished }],
  });
  return {
    finish,
    restore() {
      if (original) Object.defineProperty(Element.prototype, "getAnimations", original);
      else Reflect.deleteProperty(Element.prototype, "getAnimations");
    },
  };
}
