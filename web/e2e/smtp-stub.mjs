// Een nagebootste mailserver voor de tests: neemt e-mails aan en bewaart ze,
// zodat een test de link uit de mail kan halen. Verstuurt niets.
//   import { startSmtpStub } from "./smtp-stub.mjs";
//   const mailbox = await startSmtpStub(2525);
//   const mail = await mailbox.waitFor("ria@example.com");
import { createServer } from "node:net";

/** Zet quoted-printable (zoals nodemailer het verstuurt) terug om naar gewone tekst. */
function decodeQuotedPrintable(text) {
  const bytes = text.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  return Buffer.from(bytes, "latin1").toString("utf8");
}

export async function startSmtpStub(port = 2525) {
  const mails = [];
  const waiters = [];

  const server = createServer((socket) => {
    let buffer = "";
    let inData = false;
    let to = [];
    socket.setEncoding("latin1");
    socket.write("220 roostr-test ESMTP\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk;
      for (;;) {
        if (inData) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end === -1) return;
          const raw = buffer.slice(0, end).replace(/\r\n\.\./g, "\r\n.");
          buffer = buffer.slice(end + 5);
          inData = false;
          // Een lang onderwerp loopt door op de volgende regel, die dan met een spatie begint.
          const subject = (/^Subject: (.*(?:\r\n[ \t].*)*)$/im.exec(raw)?.[1] ?? "").replace(/\r\n(?=[ \t])/g, "");
          const mail = { to, subject, raw, text: decodeQuotedPrintable(raw) };
          mails.push(mail);
          for (const w of [...waiters]) w(mail);
          to = [];
          socket.write("250 OK\r\n");
          continue;
        }
        const line = buffer.indexOf("\r\n");
        if (line === -1) return;
        const command = buffer.slice(0, line);
        buffer = buffer.slice(line + 2);
        const verb = command.slice(0, 4).toUpperCase();
        if (verb === "EHLO" || verb === "HELO") socket.write("250 roostr-test\r\n");
        else if (verb === "RCPT") {
          to.push(/<([^>]+)>/.exec(command)?.[1] ?? "");
          socket.write("250 OK\r\n");
        } else if (verb === "DATA") {
          inData = true;
          socket.write("354 Ga verder\r\n");
        } else if (verb === "QUIT") {
          socket.write("221 Tot ziens\r\n");
          socket.end();
        } else socket.write("250 OK\r\n");
      }
    });
    socket.on("error", () => {});
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));

  return {
    mails,
    /** De eerstvolgende (of al ontvangen, nog niet opgevraagde) mail voor dit adres. */
    waitFor(address, timeout = 15_000) {
      const seen = (m) => m.to.includes(address) && !m.taken;
      const take = (m) => {
        m.taken = true;
        return m;
      };
      const ready = mails.find(seen);
      if (ready) return Promise.resolve(take(ready));
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Geen e-mail voor ${address} binnen ${timeout} ms`)), timeout);
        const waiter = (m) => {
          if (!seen(m)) return;
          clearTimeout(timer);
          waiters.splice(waiters.indexOf(waiter), 1);
          resolve(take(m));
        };
        waiters.push(waiter);
      });
    },
    /** De eerste link in een mail die met dit begin start. */
    linkIn(mail, prefix) {
      const match = new RegExp(`${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^\\s"<>]+`).exec(mail.text);
      if (!match) throw new Error(`Geen link die begint met ${prefix} in de mail "${mail.subject}"`);
      return match[0].replace(/&amp;/g, "&");
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
