// T018: initialize(operator) en devnet con la wallet admin, solo si Config no existe.
// Uso (en WSL): npx tsx scripts/initialize-config.mts ~/.config/solana/id.json <OPERATOR_ADDRESS>
import { address } from "@solana/kit";
import { findConfigPda, getInitializeInstructionAsync } from "../lib/solana/generated/src/generated/index.ts";
import { explorer, loadSigner, rpc, send, USDC } from "./lib.mts";

const [adminPath, operator] = process.argv.slice(2);
if (!adminPath || !operator) throw new Error("Uso: initialize-config.mts <admin.json> <operator address>");
const admin = await loadSigner(adminPath);
const [config] = await findConfigPda();
const existing = await rpc.getAccountInfo(config, { encoding: "base64" }).send();
if (existing.value) {
  console.log("Config ya existe:", config);
  process.exit(0);
}
const sig = await send([await getInitializeInstructionAsync({ admin, usdcMint: address(USDC), operator: address(operator) })], admin);
console.log("Config:", config);
console.log("initialize:", explorer(sig));
