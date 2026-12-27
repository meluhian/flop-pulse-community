import {fetchFinalizedBalances} from './balance.js';
import {decodeAddress} from '@polkadot/util-crypto';
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// server/runtime-errors.js
var computeChannelErrors = [
  "RequiredToplocEvidenceMissing",
  "ToplocEvidenceChannelNotOpen",
  "ZeroToplocCommitment",
  "ToplocEscalationOpen",
  "NoToplocEscalation",
  "ToplocEscalationNotExpired",
  "ChannelExists",
  "ChannelNotFound",
  "ZeroEscrow",
  "TooManyActiveReservations",
  "NotAParty",
  "BadState",
  "MeasuredRootMismatch",
  "MeasuredRootRejected",
  "BadReceiptSignature",
  "AggregateGnMismatch",
  "DuplicateVerifiedTurn",
  "VerifiedTurnOutOfBounds",
  "TooManySettlementTurns",
  "MerklePathTooLong",
  "SlaMaxTurnsTooLarge",
  "VerifiedWorkOverflow",
  "VerifiedWorkExceedsEscrow",
  "TariffExceedsEscrow",
  "TariffRegression",
  "RefundPenaltyOverflow",
  "BadEnclaveSignature",
  "UnsupportedLeafVersion",
  "LeafFieldsInconsistent",
  "LeafNotInRoot",
  "WindowNotElapsed",
  "WindowElapsed",
  "DisputeExists",
  "DisputeNotFound",
  "WrongTurnResponded",
  "BisectionNotAtLeaf",
  "BisectionNotAwaitingResponse",
  "BisectionNotAwaitingChallenge",
  "BisectionBadChildRoots",
  "BisectionBadTurnCount",
  "BisectionRoundCap",
  "SessionNotExpired",
  "GnRegression",
  "TranscriptUnavailable",
  "TranscriptNotUnrecoverable",
  "ModelWeightsLeaseExpired",
  "NotPendingAck",
  "AckWindowElapsed",
  "AckWindowNotElapsed",
  "NotNamedMiner",
  "OfferExpired",
  "OfferNotExpired",
  "OfferNonceUsed",
  "BadOfferSignature",
  "BadOfferAcceptanceSignature",
  "OfferEscrowBelowMinimum",
  "FcuNotActivated",
  "InvalidForwardTerms",
  "ForwardOfferNotFunded",
  "ForwardOfferFundingMismatch",
  "ForwardNotStarted",
  "ForwardWindowNotElapsed",
  "ForwardDeliveryOutOfBounds",
  "NoForwardAvailabilityAccrued",
  "FcuSlashPaused",
  "TooManyForwardChannels",
  "ForwardArithmeticOverflow",
  "ForwardAssignmentLockedPrincipal",
  "ForwardLotTooSmall",
  "TooManyForwardHolders",
  "ForwardHolderHasActiveDraw",
  "ForwardHolderNotFound",
  "ForwardDrawUnavailable",
  "TooManyForwardDraws",
  "ForwardBidExists",
  "ForwardBidBadPhase",
  "ForwardBidClaimInvalid",
  "ForwardBidClaimantSetInvalid",
  "ForwardBidEntropyUnavailable",
  "FinalitySafeMode",
  "ToplocToleranceNotCalibrated",
  "ToplocBandUnavailable",
  "ToplocEvidenceMismatch",
  "ToplocEvidenceChannelMismatch",
  "ToplocVerifierAccepted",
  "ValidatorNotActive",
  "InvalidValidatorSignature",
  "ToplocQuorumNotMet",
  "NotPremiumChannel",
  "PremiumRequiresInt8Exact",
  "PremiumRequiresWeightCommitment",
  "PremiumPriceFloorNotMet",
  "CertificateRejected",
  "BookkeepingRejected",
  "BookkeepingRequired",
  "MeteringRejected",
  "MeteringRequired",
  "CalibrationUnavailable",
  "SettlementExceedsCalibrationCap",
  "ToplocProfileNotPinned",
  "InvalidToplocAttestClaim",
  "ToplocClaimSubjectMismatch",
  "InvalidToplocVerdict",
  "AttestationStale",
  "DegradedWindowExtensionCapped",
  "DecodePolicyRejected",
  "DecodePolicyHashMismatch",
  "NoDisputeStanding",
  "MissingAuditEvidence",
  "AuditAlreadyClaimed",
  "AuditPoolInsufficient",
  "DisputeTurnNotSettled",
  "SettlementTariffMissing",
  "MinerRetired",
  "SessionEvidenceTooLarge",
  "SessionEvidenceConflict",
  "ForwardStateUpgradeRequired",
  "ForwardListingLocked",
  "ForwardListingUnavailable",
  "ForwardSalePriceExceeded",
  "FcuEconomicSnapshotMissing",
  "FcuObligationsOutstanding",
  "FcuPrimaryAdmissionsPaused",
  "FcuInvalidServiceProfile",
  "FcuInvalidQualification",
  "FcuServiceProfileUnknown",
  "FcuQualificationUnknown",
  "FcuQualificationConflict",
  "FcuServiceProfileUnavailable",
  "FcuInvalidServiceWindow",
  "FcuTimestampUnavailable",
  "FcuNativeIntegrationRequired",
  "MinerCapacityFullyReserved",
  "TooManyCapacityReservations",
  "ZeroCapacityReservationRate",
  "UnconsentedSessionTooLong",
  "EscrowBelowCapacityFloor",
  "AuditAuthorizationUnavailable",
  "ValidatorFeeCreditsUnavailable",
  "UnknownFeeProfile",
  "FeeProfileRequired",
  "InvalidInferenceFeeSplit",
  "ChannelPriceMissing",
  "ZeroChannelPrice"
];

// server/worker.js
var SCAN = "https://testnet.flopscan.io";
var RPC = "https://testnet.flop.network";
var FAUCET = "https://faucet.flop.network";
var GENESIS = "0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800";
var ACCOUNT_PREFIX = "0x26aa394eea5630e07c48ae0c9558cef7b99d880ec681799c0cf30e8886371da9";
var cache = /* @__PURE__ */ new Map();
var response = /* @__PURE__ */ __name((data, status = 200, headers = {}) => Response.json(data, {
  status,
  headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers }
}), "response");
async function upstream(url, options = {}, ttl = 0, format = "json") {
  const key = url + (options.body ?? "");
  const now = Date.now();
  const hit = cache.get(key);
  if (hit?.until > now) {
    if (hit.error) throw Object.assign(new Error(hit.error.message), hit.error);
    return hit.data;
  }
  try {
    const headers = { Accept: format === "text" ? "text/plain" : "application/json", "Cache-Control": "no-cache", "User-Agent": "FLOP-Pulse/1.0", ...options.headers };
    const request = { ...options, headers, redirect: "error", signal: AbortSignal.timeout(8e3) };
    let res = await fetch(url, request);
    for (const delay of [200, 500]) {
      if (res.status !== 503 || res.headers.has("Retry-After")) break;
      await res.body?.cancel();
      await new Promise((resolve) => setTimeout(resolve, delay));
      res = await fetch(url, request);
    }
    if (!res.ok) {
      const error = Object.assign(new Error(`Provider HTTP ${res.status}`), { status: res.status });
      error.retry = res.headers.get("Retry-After");
      throw error;
    }
    const data = await res[format]();
    if (data?.error) throw new Error("Provider reported an error");
    if (ttl) cache.set(key, { data, until: Date.now() + ttl });
    return data;
  } catch (error) {
    const failure = { message: error.message, status: error.status, retry: error.retry };
    cache.set(key, { error: failure, until: Date.now() + Math.max(3e3, retrySeconds(error.retry) * 1e3) });
    throw error;
  } finally {
    if (cache.size > 512) {
      for (const id of cache.keys()) {
        if (id !== key) cache.delete(id);
        if (cache.size <= 400) break;
      }
    }
  }
}
__name(upstream, "upstream");
function retrySeconds(header) {
  if (!header) return 0;
  return Math.max(0, /^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header) - Date.now()) / 1e3)) || 0;
}
__name(retrySeconds, "retrySeconds");
async function rpc(method, params = [], ttl = 0) {
  const result = await upstream(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
  }, ttl);
  if (!Object.hasOwn(result, "result")) throw new Error("Missing RPC result");
  return result.result;
}
__name(rpc, "rpc");
var isHash = /* @__PURE__ */ __name((value) => typeof value === "string" && /^0x[0-9a-f]{64}$/.test(value), "isHash");
var finalizedBlocks = /* @__PURE__ */ new Map();
async function batchRpc(requests) {
  const body = requests.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }));
  const reply = await upstream(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  }, 12e3);
  if (!Array.isArray(reply)) throw new Error("Finality RPC did not return a batch");
  const byId = new Map(reply.map((row) => [row.id, row.result]));
  return body.map(({ id }) => byId.get(id));
}
__name(batchRpc, "batchRpc");
async function finalizedView(blocks) {
  const conflicts = /* @__PURE__ */ new Set();
  const missing = [...new Set(blocks)].filter((hash) => !finalizedBlocks.has(hash));
  if (!missing.length) return { verified: finalizedBlocks, conflicts };
  const [genesis, head] = await Promise.all([
    rpc("chain_getBlockHash", [0], 36e5),
    rpc("chain_getFinalizedHead", [], 12e3)
  ]);
  if (genesis !== GENESIS || !isHash(head)) throw new Error("Unexpected finality chain");
  const finalized = await rpc("chain_getHeader", [head], 25e3);
  const tip = Number.parseInt(finalized?.number, 16);
  if (!Number.isSafeInteger(tip)) throw new Error("Finality height unavailable");
  for (let start = 0; start < missing.length; start += 25) {
    const group = missing.slice(start, start + 25);
    const headers = await batchRpc(group.map((hash) => ["chain_getHeader", [hash]]));
    const mature = group.map((hash, index) => ({ hash, height: Number.parseInt(headers[index]?.number, 16) })).filter((row) => Number.isSafeInteger(row.height) && row.height <= tip);
    if (!mature.length) continue;
    const canonical = await batchRpc(mature.map((row) => ["chain_getBlockHash", [row.height]]));
    for (let i = 0; i < mature.length; i++) {
      if (canonical[i] === mature[i].hash) finalizedBlocks.set(mature[i].hash, true);
      else if (isHash(canonical[i])) conflicts.add(mature[i].hash);
    }
  }
  if (finalizedBlocks.size > 4096) {
    for (const key of finalizedBlocks.keys()) {
      if (blocks.includes(key)) continue;
      finalizedBlocks.delete(key);
      if (finalizedBlocks.size <= 3072) break;
    }
  }
  return { verified: finalizedBlocks, conflicts };
}
__name(finalizedView, "finalizedView");
var little = /* @__PURE__ */ __name((hex) => BigInt("0x" + hex.match(/../g).reverse().join("")), "little");
const layouts = new Map();
var scan = /* @__PURE__ */ __name((path, ttl = 1e4) => upstream(SCAN + "/api/" + path, {}, ttl), "scan");
var detail = /* @__PURE__ */ __name((hash) => scan("transactions/" + hash, 864e5), "detail");
async function namedFailure(module, blockHash) {
  if (Number(module?.index) !== 103 || !isHash(blockHash) || !/^0x[0-9a-f]{2}000000$/.test(module.error)) return null;
  try {
    const block = await rpc("chain_getHeader", [blockHash], 864e5);
    if (!isHash(block?.parentHash)) return null;
    const runtime = await rpc("state_getRuntimeVersion", [block.parentHash], 864e5);
    return runtime?.specVersion === SUPPORTED_RUNTIME ? computeChannelErrors[parseInt(module.error.slice(2, 4), 16)] ?? null : null;
  } catch {
    return null;
  }
}
__name(namedFailure, "namedFailure");
async function api(request, env) {
  if (request.method !== "GET") return response({ error: "Read-only endpoint" }, 405, { Allow: "GET" });
  const url = new URL(request.url);
  const [, , route, name, extra] = url.pathname.split("/");
  if (extra !== void 0) return response({ error: "Unknown route" }, 404);
  try {
    if (route === "fee-multiplier" && !name) {
      const [genesis, head] = await Promise.all([
        rpc("chain_getBlockHash", [0], 36e5),
        rpc("chain_getFinalizedHead", [], 12e3)
      ]);
      if (genesis !== GENESIS || !isHash(head)) throw new Error("Unexpected Testnet chain");
      const key = "0x3f1467a096bcd71a5b6a0c8155e208103f2edf3bdf381debe331ab7446addfdc";
      const encoded = await rpc("state_getStorage", [key, head]);
      if (typeof encoded !== "string" || !/^0x[0-9a-f]{32}$/i.test(encoded)) {
        throw new Error("Finalized fee multiplier unavailable");
      }
      return response({ multiplier: String(little(encoded.slice(2))), updatedAt: Date.now() });
    }

    const address = request.headers.get('X-Wallet');
    try {
      if (!/^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(address) || decodeAddress(address,false,42).length !== 32) throw Error();
    } catch { return response({error:'Invalid FLOP public address'},400); }
    if (route === 'validate' && !name) return response({address});
    const wallets = {wallet:{address}};
    if (route === "limits" && !name) {
      const [chain, limits, policy] = await Promise.all([
        upstream(FAUCET + "/chain", {}, 12e4),
        upstream(FAUCET + "/limits", {}, 6e4),
        upstream(FAUCET + "/", {}, 3e5, "text").catch(() => "")
      ]);
      if (chain.genesisHash !== GENESIS || limits.claimService?.genesisHash !== GENESIS || chain.network !== "testnet") {
        throw new Error("Unexpected faucet network");
      }
      const nearCap = policy.match(/remaining whole-FLOP allowance down to (\d+(?:\.\d+)?) FLOP/i);
      return response({ limits: {
        ...limits.faucet,
        rulesStale: limits.stale !== false,
        signingHeld: limits.signingHeld,
        indexerReady: limits.claimService.indexerReady,
        earlyRefill: /qualifying refills have no address cooldown/i.test(policy),
        nearCapMinimumFlop: nearCap?.[1] ?? null
      } });
    }
    if (!Object.hasOwn(wallets, name)) return response({ error: "Unknown route" }, 404);
    const wallet = wallets[name];
    const account = `accounts/${wallet.address}`;
    const rawOffset = url.searchParams.get("offset") ?? "0";
    const offset = Number(rawOffset);
    if (!/^\d{1,6}$/.test(rawOffset) || offset % 100 !== 0) return response({ error: "Invalid offset" }, 400);
    const qs = "limit=100&offset=" + offset;
    if (route === "balance") {

      const snapshot = await fetchFinalizedBalances({address,endpoints:[RPC],layouts});
      const {balances,...info} = snapshot;
      const result = {...info,spendable:balances.wallet.spendable};
      if (!result) throw new Error("Finalized balance unavailable");
      const { fetchedAt, blockTime, ...value } = result;
      return response(value, 200, { "X-FLOP-Fetched-At": String(fetchedAt), "X-Pulse-Block-Time": String(blockTime) });
    }
    if (route === "vouchers" || route === "spend") {
      const value = await scan(account + (route === "vouchers" ? "/vouchers?limit=50" : "/inference-spend"), 2e4);
      if (value.address !== wallet.address) throw new Error("Wrong wallet in explorer response");
      return response(value);
    }
    if (route === "transactions") {
      const rows = await scan(account + "/transactions?" + qs);
      if (!Array.isArray(rows) || rows.some((row) => !isHash(row.blockHash))) throw new Error("Incomplete transaction index");
      const proof = await finalizedView(rows.map((row) => row.blockHash)).catch(() => ({ verified: finalizedBlocks, conflicts: /* @__PURE__ */ new Set() }));
      return response(rows.map(({ hash, blockHash, method, section, sender, success, timestamp }) => ({
        hash,
        blockHash,
        method,
        section,
        sender,
        success,
        timestamp,
        own: sender === wallet.address,
        finalized: proof.verified.has(blockHash),
        finalityConflict: proof.conflicts.has(blockHash)
      })));
    }
    if (route === "channels") {
      const agent = "agent=" + wallet.address;
      const body = await scan("compute-channels?" + qs + "&" + agent).catch((error) => {
        if (error.status !== 503 || error.retry) throw error;
        return scan("compute-channels?" + agent + "&" + qs);
      });
      if (!Array.isArray(body.data) || body.data.some((row) => row.agent !== wallet.address)) {
        throw new Error("Wrong wallet in channel response");
      }
      const hashes = body.data.map((row) => row.settlement?.blockHash).filter(isHash);
      const proof = await finalizedView(hashes).catch(() => ({ verified: finalizedBlocks, conflicts: /* @__PURE__ */ new Set() }));
      return response({ ...body, data: body.data.map((row) => ({
        ...row,
        settlementFinalized: row.settlement ? proof.verified.has(row.settlement.blockHash) : null,
        settlementConflict: row.settlement ? proof.conflicts.has(row.settlement.blockHash) : null
      })) });
    }
    if (route === "detail") {
      const hash = url.searchParams.get("hash");
      if (!isHash(hash)) return response({ error: "Invalid transaction hash" }, 400);
      const row = await detail(hash);
      if (row.hash !== hash || !Array.isArray(row.events)) throw new Error("Incomplete transaction detail");
      const recipients = Object.fromEntries(Object.entries(wallets).map(([label, target]) => {
        const matches = row.events.filter((e) => e.section === "balances" && e.method === "Transfer" && e.data?.to === target.address && e.data?.from === row.sender);
        return [label, matches.map((e) => e.data.amount)];
      }));
      let related = row.sender === wallet.address || recipients[name].length > 0;
      if (!related) {
        const settled = row.events.filter((e) => e.section === "computeChannel" && e.method === "Settled" && isHash(e.data?.channelId));
        for (const event of settled.slice(0, 4)) {
          const record = await scan("compute-channels/" + event.data.channelId, 3e4);
          if (record.agent === wallet.address && record.settlement?.extrinsicHash === hash && record.observationHead === "finalized") {
            related = true;
            break;
          }
        }
      }
      if (!related) return response({ error: "Transaction is outside the monitored wallet" }, 404);
      const dispatch = row.events.find((e) => e.section === "system" && e.method === "ExtrinsicFailed")?.data?.dispatchError?.Module;
      let labelTimer;
      const failureReason = await Promise.race([
        namedFailure(dispatch, row.blockHash),
        new Promise((resolve) => {
          labelTimer = setTimeout(resolve, 1800, null);
        })
      ]).finally(() => clearTimeout(labelTimer));
      const now = Date.now();
      if (!Number.isSafeInteger(row.timestamp) || row.timestamp > now + 12e4) {
        throw new Error("Invalid explorer transaction timestamp");
      }
      return response({
        hash: row.hash,
        blockHash: row.blockHash,
        sender: row.sender,
        section: row.section,
        method: row.method,
        success: row.success,
        timestamp: row.timestamp,
        recipients,
        blockNumber: row.blockNumber,
        issuance: row.events.filter(e => e.section === "ledger" && e.method === "Issued" &&
          e.data?.beneficiary === wallet.address).map(e => e.data),
        failureReason,
        events: row.events.filter((event) => {
          if (["computeChannel", "transactionPayment", "system"].includes(event.section)) return true;
          return event.section === "balances" && event.method === "Transfer" && Object.values(wallets).some((target) => [event.data?.from, event.data?.to].includes(target.address));
        }),
        verifiedTurns: row.section === "computeChannel" && ["settle", "forceSettle"].includes(row.method) && Array.isArray(row.params?.[6]) ? row.params[6].length : null
      });
    }
    return response({ error: "Unknown route" }, 404);
  } catch (error) {
    const retry = retrySeconds(error.retry);
    const status = error.status === 429 ? 429 : 503;
    return response({ error: error.message || "Provider unavailable" }, status, retry ? { "Retry-After": String(retry) } : {});
  }
}
__name(api, "api");
var worker_default = {
  fetch(request, env, context) {
    if (new URL(request.url).pathname.startsWith("/api/")) return api(request, env);
    return env.ASSETS.fetch(request);
  }
};
export default worker_default;
