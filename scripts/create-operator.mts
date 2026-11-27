// T006: genera la keypair del operador, la fondea con SOL desde la wallet admin y crea su ATA USDC.
// Uso (en WSL): npx tsx scripts/create-operator.mts ~/.config/solana/id.json
// Imprime la clave base58 UNA sola vez: pegarla en OPERATOR_SECRET_KEY de .env.local.
import { createKeyPairSignerFromPrivateKeyBytes, getBase58Decoder, lamports, address } from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { getCreateAssociatedTokenIdempotentInstructionAsync } from "@solana-program/token";
import { loadSigner, send, explorer, USDC } from "./lib.mts";

const adminPath = process.argv[2];
if (!adminPath) throw new Error("Uso: create-operator.mts <ruta a la wallet admin .json>");
const admin = await loadSigner(adminPath);
const seed = crypto.getRandomValues(new Uint8Array(32));
const operator = await createKeyPairSignerFromPrivateKeyBytes(seed);
const pub = new Uint8Array(await crypto.subtle.exportKey("raw", operator.keyPair.publicKey));
const full = new Uint8Array([...seed, ...pub]); // formato de 64 bytes de la CLI de Solana

const sig = await send(
  [
    getTransferSolInstruction({ source: admin, destination: operator.address, amount: lamports(500_000_000n) }),
    await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: admin, owner: operator.address, mint: address(USDC) }),
  ],
  admin,
);
console.log("Operador:", operator.address);
console.log("Fondeo + ATA:", explorer(sig));
console.log("\nOPERATOR_SECRET_KEY (guárdala solo en .env.local):\n" + getBase58Decoder().decode(full));
console.log(`NEXT_PUBLIC_OPERATOR_ADDRESS=${operator.address}`);
