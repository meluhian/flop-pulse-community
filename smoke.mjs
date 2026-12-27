import { chromium } from 'playwright-core';
import {encodeAddress} from '@polkadot/util-crypto';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try{
const page=await browser.newPage({viewport:{width:360,height:800},serviceWorkers:'block'});
page.setDefaultTimeout(4000);
const errors=[],calls=[];
page.on('pageerror',e=>{errors.push(e);console.log(e.message)});
await page.route('**/api/**',route=>{
 const req=route.request();
 if(req.url().endsWith('/validate'))return route.continue();
 calls.push(req.headers()['x-wallet']);
 return route.fulfill({status:503,json:{error:'offline'}});
});
await page.goto('http://127.0.0.1:8793');
assert.equal(calls.length,0);
for(const i of [1,2]){
 const address=encodeAddress(new Uint8Array(32).fill(i),42);
 if(i===2)await page.click('#change');
 calls.length=0;
 await page.fill('#address',address);
 await Promise.all([page.waitForEvent('load'),page.click('#pick button[type=submit]')]);
 await page.waitForSelector('.wallet-card');
 await page.waitForTimeout(350);
 assert.ok(calls.includes(address));
 assert.ok(calls.every(a=>!a||a===address));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.setViewportSize({width:1200,height:880});
}
await page.click('#change');
await Promise.all([page.waitForEvent('load'),page.click('#forget')]);
await page.waitForSelector('#address');
assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('community:')).length),0);
assert.deepEqual(errors,[]);
console.log('Wallet switch, forget, mobile and desktop passed');
}finally{await browser.close()}
