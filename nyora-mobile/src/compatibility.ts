import type { Metadata } from "@nyora/engine";

// Retry a failed native bridge lookup on the next user request.
export function requireApi(read: () => Promise<Metadata>) {
  let ready: Promise<Metadata> | undefined;
  return () => {
    if (!ready)
      ready = read()
        .then((metadata) => {
          if (metadata.schemaVersion !== 1 || metadata.apiVersion !== 1)
            throw Error("This engine requires a different version of Nyora.");
          return metadata;
        })
        .catch((error) => {
          ready = undefined;
          throw error;
        });
    return ready;
  };
}
