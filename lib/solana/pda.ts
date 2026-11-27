import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { address, type Address } from "@solana/kit";
import {
  findConfigPda,
  findDonationPda,
  findMissionPda,
  findVaultPda,
} from "@/lib/solana/generated/src/generated";

/** UUID (Supabase) → 16 bytes (seed de la PDA). */
export function uuidBytes(uuid: string): Uint8Array {
  const hex = uuid.replace(/-/g, "");
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new Error("UUID inválido");
  return Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)));
}

export function hexBytes32(hex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("Hash inválido");
  return Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)));
}

export async function missionPda(missionId: string): Promise<Address> {
  return (await findMissionPda({ missionId: uuidBytes(missionId) }))[0];
}
export async function vaultPda(mission: Address): Promise<Address> {
  return (await findVaultPda({ mission }))[0];
}
export async function donationPda(mission: Address, donationId: string): Promise<Address> {
  return (await findDonationPda({ mission, donationId: uuidBytes(donationId) }))[0];
}
export async function configPda(): Promise<Address> {
  return (await findConfigPda())[0];
}
export async function ataOf(owner: string, mint: Address): Promise<Address> {
  return (await findAssociatedTokenPda({ owner: address(owner), mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0];
}
