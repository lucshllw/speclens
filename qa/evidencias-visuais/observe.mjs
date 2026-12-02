/* global document, getComputedStyle, setTimeout */
import console from "node:console"
import fs from "node:fs/promises"
import path from "node:path"
import { chromium } from "@playwright/test"

const out = path.resolve("qa/evidencias-visuais")
await fs.mkdir(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const observations = []
try {
  for (const viewport of [{width:1366,height:650},{width:1440,height:900},{width:390,height:844}]) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: "reduce", permissions: ["clipboard-read","clipboard-write"] })
    const page = await context.newPage()
    const consoleErrors = []
    page.on("pageerror", error => consoleErrors.push(error.message))
    page.on("console", entry => { if (entry.type() === "error") consoleErrors.push(entry.text()) })
    const ready = async () => {
      await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve=>setTimeout(resolve,2000))]))
      await page.locator("img").evaluateAll(images => Promise.all(images.filter(img => img.getBoundingClientRect().width > 0).map(img => Promise.race([img.decode().catch(() => {}), new Promise(resolve=>setTimeout(resolve,2000))]))))
    }
    await page.goto("http://127.0.0.1:3000/", {waitUntil:"domcontentloaded", timeout:15000})
    await ready()
    await page.screenshot({path:path.join(out,"scanner-"+viewport.width+"-actual.png")})
    const home = await page.evaluate(() => {
      const bounds = selector => {
        const element=document.querySelector(selector)
        if (!element) return null
        const {x,y,width,height}=element.getBoundingClientRect()
        return {x,y,width,height}
      }
      return {
        overflow: document.documentElement.scrollWidth-document.documentElement.clientWidth,
        font:getComputedStyle(document.querySelector("h1")).fontFamily,
        hero:bounds("h1"), form:bounds("form"),cli:bounds(".cli-command"),
      }
    })
    await page.getByRole("link",{name:/E-commerce/}).click()
    await page.waitForURL("**/report/demo-ecommerce")
    await ready()
    await page.screenshot({path:path.join(out,"workbench-"+viewport.width+"-actual.png")})
    const report=await page.evaluate(() => {
      const find=selector => {
        const element=document.querySelector(selector)
        if (!element) return null
        const {x,y,width,height}=element.getBoundingClientRect()
        return {x,y,width,height}
      }
      return {
        overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
        desk:find("[class*='_desk']"),canvas:find("[aria-label='Mesa de inspeção']"),
        screenshot:find("img"), inspector:find("[aria-label='Inspector do achado']"),
        bodyOverflow:getComputedStyle(document.body).overflow,
      }
    })
    if(viewport.width===1440) {
      await page.getByRole("button",{name:"Split",exact:true}).click()
      await page.getByRole("button",{name:"Alternar para tema claro"}).click()
      await page.screenshot({path:path.join(out,"split-light-1440-actual.png")})
      observations.push({viewport,home,report,consoleErrors,splitCaptures:await page.locator("[data-viewport]").count()})
    } else if(viewport.width===390) {
      const open=page.getByRole("button",{name:"Abrir inspector",exact:true})
      const buttonBox=await open.boundingBox()
      await open.focus()
      await page.keyboard.press("Enter")
      const dialog=page.getByRole("dialog"); await page.waitForTimeout(160)
      await page.screenshot({path:path.join(out,"inspector-390-actual.png")})
      const drawer = await dialog.evaluate(element=>{
        const {x,y,width,height}=element.getBoundingClientRect()
        return {x,y,width,height, focused:document.activeElement?.getAttribute("aria-label"),bodyOverflow:getComputedStyle(document.body).overflow}
      })
      await page.keyboard.press("Escape")
      const returned=await open.evaluate(element=>document.activeElement===element)
      await page.getByRole("button",{name:/\d+ achados/}).click(); await page.waitForTimeout(160)
      await page.screenshot({path:path.join(out,"rail-390-actual.png")})
      await page.keyboard.press("Escape")
      observations.push({viewport,home,report,consoleErrors,buttonBox,drawer,focusReturned:returned})
    } else observations.push({viewport,home,report,consoleErrors})
    await context.close()
  }
  const motionContext=await browser.newContext({viewport:{width:390,height:844}, reducedMotion:"no-preference"})
  const page=await motionContext.newPage()
  await page.goto("http://127.0.0.1:3000/report/demo-ecommerce",{waitUntil:"networkidle"})
  await page.getByRole("button",{name:"Abrir inspector",exact:true}).click()
  await page.screenshot({path:path.join(out,"drawer-motion-early.png")})
  await page.waitForTimeout(220)
  await page.screenshot({path:path.join(out,"drawer-motion-settled.png")})
  observations.push({motion:"normal", dialogVisible:await page.getByRole("dialog").isVisible(),limits:"Frames at interaction and after 220 ms; no FPS assertion."})
  await motionContext.close()
} finally { await browser.close() }
await fs.writeFile(path.join(out,"observacoes.json"),JSON.stringify(observations,null,2)+"\n")
console.log(JSON.stringify(observations,null,2))
