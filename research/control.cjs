#!/usr/bin/env node
// A positive control and a deliberate error. No live agent or desktop input.
// Use a disposable browser context. Only locally supplied markup is loaded.
'use strict'
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const names = ['A', 'B']
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

async function makePage(context) {
  const page = await context.newPage()
  await page.setContent('<!doctype html><style>html,body{margin:0}main{width:360px;height:300px;touch-action:none;user-select:none}</style><main></main><input><input>')
  await page.evaluate(() => {
    const pad = document.querySelector('main')
    const state = window.probe = { edges: [], points: [], down: false, shift: false, faults: [] }
    pad.addEventListener('pointerdown', e => {
      if (state.down || e.buttons !== 1) state.faults.push('bad press')
      state.edges.push('press')
      state.down = true
      pad.setPointerCapture(e.pointerId)
    })
    pad.addEventListener('pointermove', e => {
      if (!state.down) return
      if (e.buttons !== 1 || !pad.hasPointerCapture(e.pointerId)) state.faults.push('button or capture lost')
      state.points.push([e.clientX, e.clientY])
    })
    pad.addEventListener('pointerup', () => {
      state.edges.push('release')
      state.down = false
    })
    pad.addEventListener('lostpointercapture', () => {
      if (state.down) state.faults.push('early loss of capture')
    })
    pad.addEventListener('pointercancel', () => state.faults.push('cancel'))
    for (const event of ['keydown', 'keyup']) {
      window.addEventListener(event, e => {
        if (e.key !== 'Shift') return
        state.shift = event === 'keydown'
        state.edges.push(state.shift ? 'shift down' : 'shift up')
      })
    }
  })
  return page
}

function point(i, step) {
  // Separate waveforms. Step 14 includes a real, intentional turn.
  const center = i ? 261 : 79
  const wave = Math.round(29 * Math.sin(step * (i ? 0.76 : 0.43)))
  return [center + wave + (step === 14 ? 35 : 0), 22 + step * 7]
}

async function trial(browser, start, end, inject) {
  const context = await browser.newContext({offline:true, viewport:{width:360, height:380}})
  try {
    const pages = [await makePage(context), await makePage(context)]
    const expected = [[], []]
    const get = i => pages[i].evaluate(() => window.probe)
    async function move(i, step) {
      expected[i].push(point(i,step))
      // In the negative control, give each page one point from the other curve.
      const source = inject && step === 16 ? 1-i : i
      await pages[i].mouse.move(...point(source,step))
    }
    async function release(i) {
      await pages[i].keyboard.up('Shift')
      await pages[i].mouse.up()
    }
    for (const i of [start, 1-start]) {
      await pages[i].mouse.move(...point(i,0))
      await pages[i].mouse.down()
      await pages[i].keyboard.down('Shift')
    }
    for (const i of [0,1]) {
      const state = await get(i)
      assert.ok(state.down && state.shift, 'Both pages must hold both controls')
    }
    for (let step=1; step<=28; step++) {
      // Staggered pauses test whether the other page can keep moving.
      const active = step>=7 && step<=10 ? [1] : step>=19 && step<=22 ? [0] : [0,1]
      await Promise.all(active.map(i=>move(i,step)))
      await wait(18)
    }
    await release(end)
    const survivor = await get(1-end)
    assert.ok(survivor.down && survivor.shift, 'Peer release ended the other hold')
    for (let step=29; step<=32; step++) await move(1-end,step)
    await release(1-end)
    const measurements = []
    for (const i of [0,1]) {
      const state = await get(i)
      assert.deepEqual(state.edges,['press','shift down','shift up','release'])
      assert.deepEqual(state.faults,[])
      assert.ok(!state.down && !state.shift)
      assert.equal(state.points.length,expected[i].length,'Move count changed')
      const wrong = state.points.filter(([x,y],j)=>x!==expected[i][j][0] || y!==expected[i][j][1]).length
      assert.equal(wrong,inject?1:0,'Path check returned an unexpected mismatch count')
      measurements.push({page:names[i],moves:state.points.length,wrong})
    }

    await Promise.all(pages.map(async p=>p.locator('input').first().focus()))
    for (const [a,b] of [['d','r'],['i','e'],['v','e'],['e','f'],['Tab','Tab'],['1','9']]) {
      await Promise.all([pages[0].keyboard.press(a),pages[1].keyboard.press(b)])
    }
    const text = await Promise.all(pages.map(p=>p.locator('input').evaluateAll(xs=>xs.map(x=>x.value))))
    assert.deepEqual(text,[['dive','1'],['reef','9']])
    return {condition:inject?'intentional error':'direct',firstDown:names[start],firstUp:names[end],
            pages:measurements,independentRelease:true,matchedFields:4}
  } finally {
    await context.close()
  }
}

async function main() {
  const browser = await chromium.launch({headless:true,executablePath:process.env.PW_CHROMIUM_PATH || undefined})
  try {
    const report = {mode:'Synthetic, offline, two pages in one headless Chromium context per trial',
      chromium:browser.version(),playwright:require('playwright/package.json').version,node:process.version,trials:[]}
    for (const i of [0,1]) for (const j of [0,1]) report.trials.push(await trial(browser,i,j,false))
    report.trials.push(await trial(browser,0,1,true))
    console.log(JSON.stringify(report,null,2))
  } finally {
    await browser.close()
  }
}
main().catch(error=>{console.error(error);process.exitCode=1})
