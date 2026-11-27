// FR-038: cualquiera puede ejecutar los vencimientos y la auto-aprobación de una misión.
// Uso: npx tsx scripts/crank.mts <mission uuid> <wallet.json>
import { address } from "@solana/kit";
import {
  fetchMission,
  findMissionPda,
  getCrankAutoApproveInstructionAsync,
  getCrankExpireInstruction,
  Status,
} from "../lib/solana/generated/src/generated/index.ts";
import { explorer, loadSigner, rpc, send, USDC } from "./lib.mts";

const [missionId, walletPath] = process.argv.slice(2);
if (!missionId || !walletPath) throw new Error("Uso: crank.mts <mission uuid> <wallet.json>");
const payer = await loadSigner(walletPath);
const idBytes = Uint8Array.from(missionId.replace(/-/g, "").match(/../g)!.map((h) => parseInt(h, 16)));
const [mission] = await findMissionPda({ missionId: idBytes });
const m = await fetchMission(rpc, mission);
const now = BigInt(Math.floor(Date.now() / 1000));
const review = m.data.status === Status.InReview || m.data.status === Status.InReviewOrtho;
const ix =
  review && now >= m.data.reviewDeadline
    ? await getCrankAutoApproveInstructionAsync({ payer, mission, pilot: m.data.pilot, usdcMint: address(USDC) })
    : getCrankExpireInstruction({ mission });
console.log(review ? "crank_auto_approve" : "crank_expire", "→", explorer(await send([ix], payer)));
