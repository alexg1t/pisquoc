// T019: smoke del programa en devnet con el operador. Crea una misión demo y deposita 0.01 USDC.
// Uso: OPERATOR_SECRET_KEY=... npx tsx scripts/smoke-devnet.mts
import { randomUUID } from "node:crypto";
import { address } from "@solana/kit";
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import {
  fetchMission,
  findMissionPda,
  getCreateMissionInstructionAsync,
  getDepositInstructionAsync,
  Kind,
  Source,
} from "../lib/solana/generated/src/generated/index.ts";
import { explorer, loadSigner, rpc, send, USDC } from "./lib.mts";

const operator = await loadSigner(process.env.OPERATOR_SECRET_KEY!);
const mint = address(USDC);
const bytes = (u: string) => Uint8Array.from(u.replace(/-/g, "").match(/../g)!.map((h) => parseInt(h, 16)));
const missionId = bytes(randomUUID());
const [mission] = await findMissionPda({ missionId });
const create = await getCreateMissionInstructionAsync({
  operator, usdcMint: mint, missionId, kind: Kind.QuickReport, goal: 20_000n, creator: address("11111111111111111111111111111112"),
  demo: true, funding: 300n, flight: 120n, ortho: 180n, review: 120n, take: 600n,
});
console.log("create_mission:", explorer(await send([create], operator)));
const [operatorToken] = await findAssociatedTokenPda({ owner: operator.address, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
const dep = await getDepositInstructionAsync({
  operator, mission, operatorToken, usdcMint: mint, donationId: bytes(randomUUID()), amount: 20_000n, donor: operator.address, source: Source.Simulated,
});
console.log("deposit:", explorer(await send([dep], operator)));
const m = await fetchMission(rpc, mission);
console.log("Mission", mission, "funded", m.data.funded.toString(), "status", m.data.status);
