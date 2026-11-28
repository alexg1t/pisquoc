import "server-only";
import {
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase58Encoder,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
  type KeyPairSigner,
  type Signature,
  type TransactionSigner,
} from "@solana/kit";
import { env } from "@/lib/env";

export const DEVNET_URL = "https://api.devnet.solana.com";

type Rpc = ReturnType<typeof createSolanaRpc>;

function assertDevnet(url: string) {
  // Constitución: mainnet está fuera de alcance. Rechazar cualquier cluster que no sea devnet.
  if (/mainnet/i.test(url)) throw new Error("PisquOC solo opera en devnet");
}

let rpcs: Rpc[] | null = null;
function allRpcs(): Rpc[] {
  if (!rpcs) {
    const urls = [process.env.SOLANA_RPC_URL || DEVNET_URL, process.env.SOLANA_RPC_FALLBACK_URL].filter(
      (u): u is string => !!u,
    );
    urls.forEach(assertDevnet);
    rpcs = urls.map((u) => createSolanaRpc(u));
  }
  return rpcs;
}

/** Ejecuta `fn` con el RPC principal y, si falla por red/429, con el de respaldo. */
export async function withRpc<T>(fn: (rpc: Rpc) => Promise<T>): Promise<T> {
  let last: unknown;
  for (const rpc of allRpcs()) {
    try {
      return await fn(rpc);
    } catch (e) {
      last = e;
      const msg = String((e as Error)?.message ?? e);
      // Errores del programa o de simulación no se reintentan en otro RPC.
      if (/custom program error|Simulation failed|InstructionError/i.test(msg)) throw e;
    }
  }
  throw last;
}

export const rpc = () => allRpcs()[0];

let operator: Promise<KeyPairSigner> | null = null;
export function operatorSigner(): Promise<KeyPairSigner> {
  operator ??= createKeyPairSignerFromBytes(getBase58Encoder().encode(env("OPERATOR_SECRET_KEY")));
  return operator;
}

export const usdcMint = (): Address => address(env("USDC_MINT"));
export const programId = (): Address =>
  address(process.env.NEXT_PUBLIC_PISQUOC_PROGRAM_ID || "TLapaKt4y8UceChjqdrcSjruB13jA7feSqnN5MaBbxw");

export function explorerTx(sig: string) {
  return `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
}
export function explorerAddress(a: string) {
  return `https://explorer.solana.com/address/${a}?cluster=devnet`;
}

/**
 * Firma con el operador (fee payer) y envía. El preflight de RPC simula la transacción antes
 * de aceptarla, así que un error del programa vuelve aquí sin gastar fees.
 * `onSigned` corre antes de transmitir: si el proceso muere después, la firma ya quedó guardada.
 */
export async function sendIxs(
  ixs: Instruction[],
  feePayer?: TransactionSigner,
  onSigned?: (signature: Signature) => Promise<void>,
): Promise<{ signature: Signature; confirmed: boolean }> {
  const payer = feePayer ?? (await operatorSigner());
  return withRpc(async (rpc) => {
    const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
    const msg = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(payer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
      (m) => appendTransactionMessageInstructions(ixs, m),
    );
    const tx = await signTransactionMessageWithSigners(msg);
    const signature = getSignatureFromTransaction(tx);
    await onSigned?.(signature);
    await rpc
      .sendTransaction(getBase64EncodedWireTransaction(tx), {
        encoding: "base64",
        preflightCommitment: "confirmed",
      })
      .send();
    const confirmed = await waitConfirmed(rpc, signature);
    return { signature, confirmed };
  });
}

async function waitConfirmed(rpc: Rpc, sig: Signature, timeoutMs = 30_000): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const { value } = await rpc.getSignatureStatuses([sig]).send();
    const s = value[0];
    if (s?.err) throw new Error(`Transacción fallida: ${JSON.stringify(s.err)}`);
    if (s?.confirmationStatus === "confirmed" || s?.confirmationStatus === "finalized") return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false; // sigue en vuelo: el outbox la consulta en el próximo tick
}

export async function signatureStatus(sig: string): Promise<"confirmed" | "failed" | "unknown"> {
  return withRpc(async (rpc) => {
    const { value } = await rpc.getSignatureStatuses([sig as Signature], { searchTransactionHistory: true }).send();
    const s = value[0];
    if (!s) return "unknown";
    if (s.err) return "failed";
    return s.confirmationStatus === "processed" ? "unknown" : "confirmed";
  });
}
