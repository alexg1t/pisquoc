// Genera el cliente TypeScript (@solana/kit) del programa desde el IDL de Anchor.
// Uso: npm run codegen  (después de copiar anchor/target/idl/*.json a anchor/idl/)
import { readFileSync, rmSync } from "node:fs";
import { createFromRoot } from "codama";
import { rootNodeFromAnchor, type AnchorIdl } from "@codama/nodes-from-anchor";
import { renderVisitor } from "@codama/renderers-js";

const idl = JSON.parse(readFileSync("anchor/idl/pisquoc_escrow.json", "utf8")) as AnchorIdl;
const codama = createFromRoot(rootNodeFromAnchor(idl));
await codama.accept(renderVisitor("lib/solana/generated", { deleteFolderBeforeRendering: true }));
// El package.json que genera Codama (sin "type": "module") rompe la carga ESM con tsx.
rmSync("lib/solana/generated/package.json", { force: true });
console.log("Cliente generado en lib/solana/generated");
