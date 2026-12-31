// Een nagebootste pushdienst voor de browsertests: ontvangt pushberichten op 127.0.0.1 en ontcijfert
// ze met de sleutels van een nagebootst toestel, zoals een browser dat zou doen.
import { createECDH, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";

const ece = createRequire(import.meta.url)("http_ece");

export async function startPushStub(port) {
  const device = createECDH("prime256v1");
  device.generateKeys();
  const auth = randomBytes(16).toString("base64url");
  const received = [];
  const waiters = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const message = { path: req.url, headers: req.headers };
      try {
        message.payload = JSON.parse(ece.decrypt(Buffer.concat(chunks), { version: "aes128gcm", privateKey: device, authSecret: auth }).toString());
      } catch (e) {
        message.error = String(e);
      }
      received.push(message);
      for (const w of [...waiters]) w(message);
      res.writeHead(201).end();
    });
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return {
    received,
    /** Het abonnement zoals een browser het aan Roostr zou geven. */
    subscription: (name) => ({ endpoint: `http://127.0.0.1:${port}/push/${name}`, keys: { p256dh: device.getPublicKey("base64url"), auth } }),
    /** Het eerstvolgende pushbericht dat aan deze voorwaarde voldoet. */
    waitFor(match, timeout = 15_000) {
      const ready = received.find(match);
      if (ready) return Promise.resolve(ready);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Geen pushbericht binnen ${timeout} ms`)), timeout);
        const waiter = (m) => {
          if (!match(m)) return;
          clearTimeout(timer);
          waiters.splice(waiters.indexOf(waiter), 1);
          resolve(m);
        };
        waiters.push(waiter);
      });
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
