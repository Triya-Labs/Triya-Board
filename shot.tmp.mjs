import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
for (const [w,h] of [[1440,900],[1024,768],[768,1024]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on("console", m => { if (m.type()==="error") console.log("ERR", m.text()); });
  await page.goto("http://localhost:4173/");
  await page.waitForSelector("[data-testid=pdf-menu]:not([disabled])", {timeout: 30000});
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `/tmp/scr/a-${w}.png` });
  await page.close();
}
await browser.close();
