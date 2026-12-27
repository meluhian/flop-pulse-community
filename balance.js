import { Metadata, TypeRegistry } from '@polkadot/types';
import { hexToU8a, u8aConcat, u8aToHex } from '@polkadot/util';
import { blake2AsU8a, decodeAddress, xxhashAsU8a } from '@polkadot/util-crypto';

export const GENESIS = '0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
export const STALE_AFTER_MS = 720_000;
const validatedSpecs = new Set([1014057, 1014058]);
const hash = value => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value);
const hex = value => typeof value === 'string' && /^0x(?:[0-9a-f]{2})+$/i.test(value);
const prefix = (pallet, entry) => u8aConcat(xxhashAsU8a(pallet, 128), xxhashAsU8a(entry, 128));

export function decodeLayout(metadataHex) {
  if (!hex(metadataHex) || !/^0x6d6574610[ef]/i.test(metadataHex)) throw new Error('Unsupported SCALE metadata');
  const registry = new TypeRegistry();
  const metadata = new Metadata(registry, metadataHex);
  if (metadata.toHex().toLowerCase() !== metadataHex.toLowerCase()) throw new Error('Non-canonical SCALE metadata');
  registry.setMetadata(metadata);
  const pallet = name => metadata.asLatest.pallets.find(p => p.name.eq(name));
  const system = pallet('System').storage.unwrap();
  const account = system.items.find(item => item.name.eq('Account'));
  const map = account.type.asMap;
  const type = id => registry.lookup.getSiType(id).def;
  const primitive = (id, name) => type(id).isPrimitive && type(id).asPrimitive.type === name;
  const fields = (id, names) => {
    const result = type(id).asComposite.fields;
    if (result.length !== names.length || result.some((f, i) => !f.name.unwrap().eq(names[i]))) {
      throw new Error('Account fields changed');
    }
    return result.map(f => f.type);
  };
  const [nonce, consumers, providers, sufficients, data] = fields(map.value,
    ['nonce', 'consumers', 'providers', 'sufficients', 'data']);
  const [free, reserved, frozen, flags] = fields(data, ['free', 'reserved', 'frozen', 'flags']);
  const key = type(map.key).asComposite.fields;
  const bytes = key.length === 1 && type(key[0].type).asArray;
  const flagFields = type(flags).asComposite.fields;
  const ed = pallet('Balances').constants.find(c => c.name.eq('ExistentialDeposit'));
  if (map.hashers.length !== 1 || map.hashers[0].type !== 'Blake2_128Concat'
      || !bytes || !bytes.len.eq(32) || !primitive(bytes.type, 'U8')
      || ![nonce, consumers, providers, sufficients].every(id => primitive(id, 'U32'))
      || ![free, reserved, frozen, ed.type].every(id => primitive(id, 'U128'))
      || flagFields.length !== 1 || !primitive(flagFields[0].type, 'U128')
      || ed.value.toU8a(true).length !== 16) throw new Error('Account storage types changed');
  const existentialDeposit = registry.createType('u128', ed.value.toU8a(true)).toBigInt();
  if (existentialDeposit <= 0n) throw new Error('Unexpected existential deposit');
  return {
    existentialDeposit,
    key(address) {
      const pk = decodeAddress(address, false, 42);
      return u8aToHex(u8aConcat(prefix(system.prefix.toString(), account.name.toString()), blake2AsU8a(pk, 128), pk));
    },
    decode(value) {
      const input = value === null ? account.fallback.toHex() : value;
      if (!hex(input) || input.length !== 162) throw new Error('Invalid System.Account SCALE value');
      const raw = registry.createType(registry.lookup.getTypeDef(map.value).type, hexToU8a(input));
      const free = raw.data.free.toBigInt();
      const reserved = raw.data.reserved.toBigInt();
      const frozen = raw.data.frozen.toBigInt();
      // pallet_balances::reducible_balance(Preserve, Polite).
      const frozenFree = frozen > reserved ? frozen - reserved : 0n;
      const floor = frozenFree > existentialDeposit ? frozenFree : existentialDeposit;
      return { free, reserved, frozen, spendable: free > floor ? free - floor : 0n, nonce: raw.nonce.toNumber() };
    },
  };
}

async function rpc(fetcher, endpoint, method, params = []) {
  const response = await fetcher(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) throw Object.assign(new Error('RPC HTTP failure'), {
    status: response.status, retry: response.headers?.get('Retry-After')
  });
  const body = await response.json();
  if (body.jsonrpc !== '2.0' || body.id !== 1 || body.error || !Object.hasOwn(body, 'result')) {
    throw new Error('Invalid RPC response');
  }
  return body.result;
}

export async function fetchFinalizedBalances({ address, endpoints, fetcher = fetch, now = Date.now, layouts }) {
  for (const endpoint of new Set(endpoints)) {
    try {
      const read = (method, ...params) => rpc(fetcher, endpoint, method, params);
      const [genesis, head] = await Promise.all([read('chain_getBlockHash', 0), read('chain_getFinalizedHead')]);
      if (genesis !== GENESIS || !hash(head)) throw new Error('Unexpected chain');
      const [runtime, timestamp] = await Promise.all([
        read('state_getRuntimeVersion', head),
        read('state_getStorage', u8aToHex(prefix('Timestamp', 'Now')), head),
      ]);
      if (runtime.specName !== 'flop-testnet' || !validatedSpecs.has(runtime.specVersion)) {
        throw new Error('Runtime semantics require review');
      }
      if (!hex(timestamp) || timestamp.length !== 18) throw new Error('Invalid block timestamp');
      const blockTime = Number(new DataView(hexToU8a(timestamp).buffer).getBigUint64(0, true));
      if (!Number.isSafeInteger(blockTime) || blockTime <= 0 || blockTime > now() + 30_000
          || now() - blockTime > STALE_AFTER_MS) throw new Error('Finalized head outside freshness window');
      const identity = JSON.stringify([genesis, runtime.specName, runtime.specVersion, runtime.implVersion, runtime.transactionVersion]);
      let layout = layouts?.get(identity);
      if (!layout) {
        layout = decodeLayout(await read('state_getMetadata', head));
        layouts?.clear();
        layouts?.set(identity, layout);
      }
      const balances = await Promise.all(Object.entries({wallet:address}).map(async ([name, address]) => {
        const result = layout.decode(await read('state_getStorage', layout.key(address), head));
        return [name, Object.fromEntries(Object.entries(result).map(([key, value]) =>
          [key, typeof value === 'bigint' ? String(value) : value]))];
      }));
      return { head, blockTime, fetchedAt: now(), specVersion: runtime.specVersion, balances: Object.fromEntries(balances) };
    } catch (error) {
      if (error.status === 429 || error.retry) throw error;
      // Restart the entire snapshot on the next endpoint.
    }
  }
  throw new Error('No RPC supplied a valid finalized balance snapshot');
}

