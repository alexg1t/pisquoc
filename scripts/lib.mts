// Utilidades compartidas de los scripts (se corren con `npx tsx`, fuera de Next).
import { readFileSync } from "node:fs";
import {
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
  type Instruction,
  type KeyPairSigner,
} from "@solana/kit";

export const RPC_URL = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
if (/mainnet/i.test(RPC_URL)) throw new Error("Solo devnet");
export const rpc = createSolanaRpc(RPC_URL);
export const USDC = process.env.USDC_MINT || "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

/** Lee un keypair de un archivo JSON de la CLI de Solana o de una clave base58. */
export async function loadSigner(fileOrBase58: string): Promise<KeyPairSigner> {
  const bytes = fileOrBase58.endsWith(".json")
    ? Uint8Array.from(JSON.parse(readFileSync(fileOrBase58, "utf8")))
    : getBase58Encoder().encode(fileOrBase58);
  return createKeyPairSignerFromBytes(bytes);
}

export async function send(ixs: Instruction[], payer: KeyPairSigner): Promise<string> {
  const { value: blockhash } = await rpc.getLatestBlockhash().send();
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  );
  const tx = await signTransactionMessageWithSigners(msg);
  const sig = getSignatureFromTransaction(tx);
  await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64" }).send();
  for (let i = 0; i < 40; i++) {
    const { value } = await rpc.getSignatureStatuses([sig]).send();
    if (value[0]?.err) throw new Error(`Falló: ${JSON.stringify(value[0].err)}`);
    if (value[0]?.confirmationStatus === "confirmed" || value[0]?.confirmationStatus === "finalized") return sig;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return sig;
}

export const explorer = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
