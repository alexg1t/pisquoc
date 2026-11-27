# pisquoc_escrow (programa onchain de PisquOC)

Escrow de misiones de dron para GRD. El contrato completo está en
[`specs/001-pisquoc-mvp/contracts/program.md`](../specs/001-pisquoc-mvp/contracts/program.md).

| Dato | Valor |
|---|---|
| Program ID | `TLapaKt4y8UceChjqdrcSjruB13jA7feSqnN5MaBbxw` |
| Cluster | devnet (todavía no desplegado) |
| Anchor | CLI 1.0.1 / `anchor-lang` 1.2.x |
| Admin (deploy e `initialize`) | wallet de la CLI en WSL (`~/.config/solana/id.json`) |
| Keypair del programa | `target/deploy/pisquoc_escrow-keypair.json`, respaldada en `~/.config/solana/pisquoc_escrow-keypair.json` (WSL). **No va al repo** |
| Config PDA | `["config"]` (pendiente de `initialize`) |

## Comandos (en WSL, dentro de `/mnt/d/hacksol/anchor`)

```bash
anchor build                               # compila el .so y genera el IDL
cargo test                                 # tests LiteSVM (usa el .so de target/deploy: correr anchor build antes)
anchor deploy --provider.cluster devnet    # despliega con la wallet admin
cp target/idl/pisquoc_escrow.json idl/     # después de cada cambio de interfaz
```

En Windows, después de copiar el IDL: `npm run codegen`.
