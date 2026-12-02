import console from "node:console"
import { chromium } from "@playwright/test"
import fs from "node:fs/promises"
const browser = await chromium.launch({headless:true})
try {
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:2,reducedMotion:"reduce"})
 await page.goto("http://127.0.0.1:3000/report/demo-ecommerce",{waitUntil:"networkidle"})
 const evidence=page.getByRole("region",{name:"Evidência do achado",exact:true})
 await evidence.focus()
 await evidence.press("End")
 await page.waitForTimeout(100)
 const patch=page.getByRole("region",{name:"Diff sugerido",exact:true})
 const patchBox=await patch.boundingBox()
 const evidenceBox=await evidence.boundingBox()
 await page.screenshot({path:"qa/evidencias-visuais/workbench-1440-inspector-scrolled.png"})
 const controlBoxes={}
 for(const label of ["Copiar Patch","Copiar Review PR (Markdown)","Copiar Prompt SDD"]) controlBoxes[label]=await page.getByRole("button",{name:label,exact:true}).boundingBox()
 console.log(JSON.stringify({patchBox,evidenceBox,controlBoxes},null,2))
 await fs.writeFile("qa/evidencias-visuais/inspector-scroll.json",JSON.stringify({patchBox,evidenceBox,controlBoxes},null,2))
} finally {await browser.close()}
