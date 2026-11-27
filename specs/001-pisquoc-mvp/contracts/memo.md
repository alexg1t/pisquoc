# Contract: memo onchain (interfaz pública de verificación)

Cualquier persona puede verificar la trazabilidad leyendo los memos que firma la **wallet tesorería**
de PisquOC en Solana devnet. Este formato es la interfaz pública del producto.

## Firmante y programa

- Firmante: la wallet tesorería (`TREASURY_ADDRESS`, que se publica en el footer de la web).
- Programa: SPL Memo (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`).
- Codificación: JSON UTF-8 compacto, sin espacios, de **≤ 400 bytes**.

## Esquema (v1)

```json
{"app":"pisquoc","v":1,"m":"<mission uuid>","e":"<evento>","a":"<monto base units>","p":"<parte>","h":"<sha256 hex>","r":"<referencia>","fiat":"simulado"}
```

| Clave | Obligatoria | Valor |
|---|---|---|
| `app` | sí | `"pisquoc"` |
| `v` | sí | `1` |
| `m` | sí | UUID de la misión |
| `e` | sí | `donation`, `delivery`, `approval`, `auto_approval`, `payout`, `refund` o `reassignment` |
| `a` | en donation, payout, refund y reassignment | Monto en unidades base de USDC (string) |
| `p` | en delivery, approval y payout | `single`, `raw` u `ortho` |
| `h` | en delivery | `manifest_sha256` de la entrega |
| `r` | opcional | donation real: firma de la transferencia del donante. refund o reassignment: id del evento de donación. reassignment: también va `"t":"<mission destino>"` |
| `fiat` | solo en donaciones simuladas | `"simulado"` |

## Reglas

- **payout y refund**: una sola transacción con `transferChecked` (USDC) + `memo`. La firma de la
  transacción es a la vez la de la transferencia y la del memo.
- **donation real**: el donante transfiere con Pollar en su propia transacción. La tesorería publica
  después el memo con `r` = la firma de esa transferencia. El verificador comprueba las dos.
- **delivery, approval, auto_approval y reassignment**: transacción de solo memo (no mueven USDC).
- Los valores de memos ajenos o desconocidos se ignoran. El verificador solo confía en memos firmados
  por la tesorería y con `app = "pisquoc"`.
- Si se cambia el esquema, se incrementa `v`.

## Verificación manual (SC-008)

1. En la línea de tiempo de la misión, hacer clic en el enlace del evento. Abre el explorer de
   devnet con la firma.
2. Comprobar que el firmante es `TREASURY_ADDRESS`, que el memo tiene `m` igual al id de la misión,
   y que en un payout la transferencia va a la wallet del piloto por el monto `a`.
