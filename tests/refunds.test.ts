import { describe, expect, it } from "vitest";
import { dueRefunds } from "@/lib/ledger/refunds";

const failedAt = "2026-11-27T12:00:00.000Z";
const t0 = Date.parse(failedAt);
const claim = 72 * 3600_000;
const m = { creator_id: "creator", failed_at: failedAt };
const donations = [
  { id: "base", actor_id: "creator" },
  { id: "bonus-a", actor_id: "ana" },
  { id: "bonus-b", actor_id: "beto" },
];

describe("dueRefunds", () => {
  it("devuelve al creador de inmediato y espera la ventana para los donantes", () => {
    expect(dueRefunds(m, donations, new Set(), t0, claim)).toEqual(["base"]);
    expect(dueRefunds(m, donations, new Set(), t0 + claim - 1, claim)).toEqual(["base"]);
  });

  it("al terminar la ventana devuelve todo lo que nadie reclamó", () => {
    expect(dueRefunds(m, donations, new Set(["base", "bonus-a"]), t0 + claim, claim)).toEqual(["bonus-b"]);
  });

  it("nunca repite una donación ya devuelta o reasignada", () => {
    expect(dueRefunds(m, donations, new Set(["base", "bonus-a", "bonus-b"]), t0 + 2 * claim, claim)).toEqual([]);
  });

  it("no hace nada si la misión no falló", () => {
    expect(dueRefunds({ creator_id: "creator", failed_at: null }, donations, new Set(), t0 + 2 * claim, claim)).toEqual([]);
  });
});
