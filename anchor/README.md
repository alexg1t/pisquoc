# pisquoc_escrow (programa onchain de PisquOC)

Escrow de misiones de dron para GRD. El contrato completo está en
[`specs/001-pisquoc-mvp/contracts/program.md`](../specs/001-pisquoc-mvp/contracts/program.md).

| Dato | Valor |
|---|---|
| Program ID | `TLapaKt4y8UceChjqdrcSjruB13jA7feSqnN5MaBbxw` |
| Cluster | **devnet**, desplegado el 2026-11-27 (slot 526942789), firma `2ncrwCRshht7qy6XXJmujqnizmnUjT4ogjsgPFRy7qMXf26cm7obAAF7mixxpK9TDHo5CeTrpe7hU9Mb7NZZcRT6` |
| Operador | `4SJbYKH18nduh9sfxSUu4V2rshpxmxHJqAiHFwgqXfyT` (clave solo en `.env.local`) |
| Anchor | CLI 1.0.1 / `anchor-lang` 1.2.x |
| Admin (deploy e `initialize`) | wallet de la CLI en WSL (`~/.config/solana/id.json`) |
| Keypair del programa | `target/deploy/pisquoc_escrow-keypair.json`, respaldada en `~/.config/solana/pisquoc_escrow-keypair.json` (WSL). **No va al repo** |
| Config PDA | `AytfjvnmfFtQjNhEuMKWnjRjcJKHU25Py39QZrMPsMJS` (`initialize`: `3xuzk7PsHoVfJtEvpUWH3Jc4imbgJiix5mrzndWdwBx3XH7ZAQS9pePpkkzyDa88jKJoTFabGMFqHsnmC6rpiB4u`) |

## Comandos (en WSL, dentro de `/mnt/d/hacksol/anchor`)

```bash
anchor build                               # compila el .so y genera el IDL
cargo test                                 # tests LiteSVM (usa el .so de target/deploy: correr anchor build antes)
anchor deploy --provider.cluster devnet    # despliega con la wallet admin
cp target/idl/pisquoc_escrow.json idl/     # después de cada cambio de interfaz
```

En Windows, después de copiar el IDL: `npm run codegen`.
