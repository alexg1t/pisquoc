import "server-only";
import type { Signature } from "@solana/kit";
import { ApiError } from "@/lib/api/http";
import { operatorSigner, usdcMint, withRpc } from "@/lib/solana/client";

/**
 * Verifica en la cadena un `sendPayment` de Pollar (research R2): confirmada, mint USDC, el
 * operador recibe `amount` y el donante es la wallet que pierde ese monto. Los datos de la
 * cadena se tratan como no confiables.
 */
export async function verifyPayment(sig: string, donor: string, amount: bigint): Promise<void> {
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) throw new ApiError(400, "BAD_SIGNATURE", "Firma inválida");
  const tx = await withRpc((rpc) =>
    rpc
      .getTransaction(sig as Signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0, encoding: "json" })
      .send(),
  );
  if (!tx || tx.meta?.err) throw new ApiError(409, "PAYMENT_NOT_CONFIRMED", "El pago todavía no está confirmado");

  const mint = usdcMint();
  const operator = (await operatorSigner()).address;
  const delta = (owner: string) => {
    const find = (list: readonly { owner?: string; mint: string; uiTokenAmount: { amount: string } }[] | null | undefined) =>
      BigInt(list?.find((b) => b.owner === owner && b.mint === mint)?.uiTokenAmount.amount ?? "0");
    return find(tx.meta?.postTokenBalances as never) - find(tx.meta?.preTokenBalances as never);
  };
  if (delta(operator) !== amount) throw new ApiError(409, "PAYMENT_MISMATCH", "El monto recibido no coincide");
  if (delta(donor) !== -amount) throw new ApiError(409, "PAYMENT_MISMATCH", "El pago no salió de tu cuenta");
}
