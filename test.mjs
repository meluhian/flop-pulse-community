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

import {recoverCredits} from './public/model.js';
test('backfill a truncated Agent page without adding miner or legacy credits',()=>{
 const hash=i=>'0x'+String(i).padStart(64,'0');
 const rows=Array.from({length:52},(_,i)=>({agent:'A',status:'settled',statusBlock:1497059+i,
   settlement:{kind:'settled',hash:hash(i+100),blockHash:hash(i),finalized:true}}));
 const record={head:1497111,count:52,firstBlock:1497059,lastBlock:1497110,lifetime:'1020',instrument:'agent',units:null,
   events:rows.slice(2).map(c=>({blockNumber:c.statusBlock,blockHash:c.settlement.blockHash,units:'20'}))};
 const tx={hash:hash(101),blockHash:hash(1),blockNumber:1497060,success:true,issuance:[
   {instrument:'miner',beneficiary:'A',units:'999'},{instrument:'agent',beneficiary:'A',units:'10'}]};
 const details={[tx.hash]:tx};
 assert.equal(recoverCredits(record,rows,{},'A').length,1);
 recoverCredits(record,rows.slice(1),details,'A');
 assert.equal(record.units,null);
 rows[1].settlement.finalized=false;
 recoverCredits(record,rows,details,'A');
 assert.equal(record.units,null);
 rows[1].settlement.finalized=true;
 tx.issuance.push(tx.issuance[1]);
 recoverCredits(record,rows,details,'A');
 assert.equal(record.units,null);
 tx.issuance.pop();
 recoverCredits(record,rows,details,'A');
 recoverCredits(record,rows,details,'A');
 assert.equal(record.units,'1010');
});

import {activity} from './public/model.js';
test('a finalized channel settlement survives an unavailable or generic transaction index',()=>{
 const hash='0x'+'1'.repeat(64),blockHash='0x'+'2'.repeat(64);
 const settlement={hash,blockHash,kind:'settled',timestamp:2000,finalized:true};
 const c={id:'0x'+'3'.repeat(64),openedAt:1000,openedBlock:1,status:'settled',settlement};
 for(const tx of [undefined,[{hash,blockHash,kind:'other',status:'success',finalized:true,timestamp:2000}]]){
  const rows=activity(tx,[c]);
  assert.equal(rows.length,2);
  assert.equal(rows[0].kind,'settlement');
  assert.equal(rows[1].channelOnly,true);
 }
});
