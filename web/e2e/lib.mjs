// Gedeelde hulpjes voor de browsertests.

/**
 * Opent het tabblad Gegevens. Vlak na het laden van een pagina kan een klik te vroeg komen
 * (de knoppen staan er al, maar reageren nog niet): klik daarom tot het tabblad openstaat.
 */
export async function openData(page) {
  const tab = page.getByRole("button", { name: "Gegevens", exact: true });
  const opened = page.getByRole("button", { name: /^Lesopdrachten/ });
  for (let i = 0; i < 20 && !(await opened.isVisible()); i++) {
    await tab.click();
    await opened.waitFor({ timeout: 1500 }).catch(() => {});
  }
  await opened.waitFor();
}

/**
 * Klikt op een knop die een Excel-werkmap downloadt en geeft de bestandsnaam, de namen van de
 * bladen en alle tekst uit de bladen terug.
 */
export async function downloadWorkbook(page, button) {
  const { readFile } = await import("node:fs/promises");
  const { strFromU8, unzipSync } = await import("fflate");
  const download = page.waitForEvent("download");
  await button.click();
  const file = await download;
  const parts = unzipSync(new Uint8Array(await readFile(await file.path())));
  const sheets = [...strFromU8(parts["xl/workbook.xml"]).matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]);
  const text = Object.entries(parts)
    .filter(([name]) => name.startsWith("xl/worksheets/sheet"))
    .map(([, bytes]) => [...strFromU8(bytes).matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]).join("\n"))
    .join("\n");
  return { name: file.suggestedFilename(), sheets, text, logo: Boolean(parts["xl/media/image1.png"]) };
}
