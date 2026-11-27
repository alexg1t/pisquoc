import "server-only";
import { address, type Address, type Instruction, type TransactionSigner } from "@solana/kit";
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import {
  getApproveInstructionAsync,
  getCrankAutoApproveInstructionAsync,
  getCrankExpireInstruction,
  getCreateMissionInstructionAsync,
  getDepositInstructionAsync,
  getReassignInstructionAsync,
  getRefundInstructionAsync,
  getRejectInstructionAsync,
  getSubmitDeliveryInstructionAsync,
  getTakeInstructionAsync,
  Kind,
  Source,
} from "@/lib/solana/generated/src/generated";
import { operatorSigner, usdcMint } from "@/lib/solana/client";
import { donationPda, hexBytes32, missionPda, uuidBytes } from "@/lib/solana/pda";

// Builders de cada instrucción (contracts/program.md). Las direcciones de piloto y donante
// siempre vienen de profiles.solana_address leído en el servidor, nunca del cliente.

// Debe coincidir con Durations::standard() del programa.
export const STANDARD_DURATIONS = { funding: 3_600n, flight: 43_200n, ortho: 172_800n, review: 259_200n, take: 604_800n };

export async function createMissionIx(p: {
  missionId: string;
  kind: "quick_report" | "mapping";
  goal: bigint;
  creator: string;
  demo: boolean;
  durations: { funding: bigint; flight: bigint; ortho: bigint; review: bigint; take: bigint };
}): Promise<Instruction> {
  return getCreateMissionInstructionAsync({
    operator: await operatorSigner(),
    usdcMint: usdcMint(),
    missionId: uuidBytes(p.missionId),
    kind: p.kind === "mapping" ? Kind.Mapping : Kind.QuickReport,
    goal: p.goal,
    creator: address(p.creator),
    demo: p.demo,
    ...p.durations,
  });
}

export async function depositIx(p: {
  missionId: string;
  donationId: string;
  amount: bigint;
  donor: string;
  simulated: boolean;
}): Promise<Instruction> {
  const operator = await operatorSigner();
  const mint = usdcMint();
  const [operatorToken] = await findAssociatedTokenPda({ owner: operator.address, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  return getDepositInstructionAsync({
    operator,
    mission: await missionPda(p.missionId),
    operatorToken,
    usdcMint: mint,
    donationId: uuidBytes(p.donationId),
    amount: p.amount,
    donor: address(p.donor),
    source: p.simulated ? Source.Simulated : Source.Pollar,
  });
}

export async function takeIx(missionId: string, pilot: string) {
  return getTakeInstructionAsync({ operator: await operatorSigner(), mission: await missionPda(missionId), pilot: address(pilot) });
}

export async function submitDeliveryIx(missionId: string, manifestHex: string) {
  return getSubmitDeliveryInstructionAsync({
    operator: await operatorSigner(),
    mission: await missionPda(missionId),
    hash: hexBytes32(manifestHex),
  });
}

export async function rejectIx(missionId: string) {
  return getRejectInstructionAsync({ operator: await operatorSigner(), mission: await missionPda(missionId) });
}

export async function approveIx(missionId: string, pilot: string, auto = false, payer?: TransactionSigner) {
  const input = {
    payer: payer ?? (await operatorSigner()),
    mission: await missionPda(missionId),
    pilot: address(pilot),
    usdcMint: usdcMint(),
  };
  return auto ? getCrankAutoApproveInstructionAsync(input) : getApproveInstructionAsync(input);
}

export async function crankExpireIx(missionId: string) {
  return getCrankExpireInstruction({ mission: await missionPda(missionId) });
}

export async function refundIx(missionId: string, donationEventId: string, donor: string, payer?: TransactionSigner) {
  const mission = await missionPda(missionId);
  return getRefundInstructionAsync({
    payer: payer ?? (await operatorSigner()),
    mission,
    donation: await donationPda(mission, donationEventId),
    donor: address(donor),
    usdcMint: usdcMint(),
  });
}

export async function reassignIx(p: {
  fromMissionId: string;
  donationEventId: string;
  targetMissionId: string;
  newDonationId: string;
}) {
  const mission = await missionPda(p.fromMissionId);
  return getReassignInstructionAsync({
    operator: await operatorSigner(),
    mission,
    donation: await donationPda(mission, p.donationEventId),
    targetMission: await missionPda(p.targetMissionId),
    usdcMint: usdcMint(),
    newDonationId: uuidBytes(p.newDonationId),
  });
}

export type { Address };
