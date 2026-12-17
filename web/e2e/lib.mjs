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
