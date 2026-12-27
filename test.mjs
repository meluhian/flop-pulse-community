import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeAddress} from '@polkadot/util-crypto';
import worker from './worker.js';
import {checkpoint,rollingCredits} from './public/model.js';
const addresses=[1,2].map(i=>encodeAddress(new Uint8Array(32).fill(i),42));
const request=(address,path='validate')=>worker.fetch(new Request('https://example.org/api/'+path,{headers:{'X-Wallet':address}}),{});
test('validates checksum and rejects missing input',async()=>{
 for(const address of addresses)assert.equal((await (await request(address)).json()).address,address);
 for(const bad of ['',addresses[0].slice(0,-1)+'0','5'.repeat(48)])assert.equal((await request(bad)).status,400);
});
test('two wallets never share explorer results',async t=>{
 t.mock.method(globalThis,'fetch',async url=>Response.json({address:String(url).split('/accounts/')[1].split('/')[0]}));
 for(const address of [...addresses,addresses[0]])assert.equal((await (await request(address,'vouchers/wallet')).json()).address,address);
});
test('Agent credit deduplication, rolling window and incomplete history',()=>{
 const now=1800000000000;
 const row={instrument:'A',source:'Agent',blockHash:'0x'+'a'.repeat(64),eventIndex:2,blockNumber:1500000,timestamp:now-1,units:'1000000000000000001'};
 const stream={...row,mints:1,totalUnits:row.units,lastBlock:row.blockNumber};
 const payload={head:'finalized',finalizedBlock:1500001,streams:[stream],recent:[row,row,{...row,source:'Miner'}]};
 const c=checkpoint('wallet',payload,null,now);
 assert.equal(c.units,row.units);
 assert.equal(rollingCredits(c,now),BigInt(row.units));
 assert.equal(rollingCredits(c,now+86400000),0n);
 stream.mints=80;stream.totalUnits='2000000000000000000';
 assert.equal(checkpoint('wallet',payload,null,now).units,null);
});
