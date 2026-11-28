import { describe, expect, it } from "vitest";
import { polygonToKml } from "@/lib/geo/kml";
import { signIntent, verifyIntent } from "@/lib/donations/intent";
import { nextAction } from "@/lib/ledger/next-action";
import { fromBase, toBase } from "@/lib/money";
import { hectares, squareAround, validatePolygon } from "@/lib/geo/area";

const poly = {
  type: "Polygon" as const,
  coordinates: [[[-77.05, -12.05], [-77.04, -12.05], [-77.04, -12.04], [-77.05, -12.05]]],
};

describe("kml", () => {
  it("genera un Polygon cerrado con lng,lat,0", () => {
    const kml = polygonToKml("Quebrada <X>", poly, 80);
    expect(kml).toContain("<Polygon>");
    expect(kml).toContain("-77.05,-12.05,0 -77.04,-12.05,0 -77.04,-12.04,0 -77.05,-12.05,0");
    expect(kml).toContain("Quebrada &lt;X&gt;");
    expect(kml).toContain("80 m");
  });
});

describe("intent", () => {
  const base = { missionId: "m", profileId: "p", method: "pollar" as const, amountUsdc: "1000000" };
  it("firma y verifica", () => {
    expect(verifyIntent(signIntent(base, "s"), "s").amountUsdc).toBe("1000000");
  });
  it("rechaza alteraciones y otro secreto", () => {
    const t = signIntent(base, "s");
    const [p, mac] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ ...base, amountUsdc: "9", exp: Date.now() + 1e6 })).toString("base64url");
    expect(() => verifyIntent(`${forged}.${mac}`, "s")).toThrow();
    expect(() => verifyIntent(`${p}.${mac}`, "otro")).toThrow();
  });
  it("vence", () => {
    const t = signIntent(base, "s", 1000, 0);
    expect(() => verifyIntent(t, "s", 5000)).toThrow("vencido");
  });
});

describe("nextAction", () => {
  it("no reenvía si hay firma en vuelo", () => {
    const now = Date.parse("2026-11-27T12:00:00Z");
    const fresh = new Date(now - 60_000).toISOString();
    expect(nextAction({ status: "failed", tx_signature: "sig", attempts: 1, sending_at: fresh }, { signature: "unknown" }, now)).toBe("wait");
    expect(nextAction({ status: "sending", tx_signature: null, attempts: 1, sending_at: fresh }, {}, now)).toBe("wait");
    expect(nextAction({ status: "sending", tx_signature: "sig", attempts: 1 }, { signature: "confirmed" })).toBe("mark_confirmed");
  });
  it("reintenta un 'sending' de un proceso muerto", () => {
    const now = Date.parse("2026-11-27T12:00:00Z");
    const old = new Date(now - 6 * 60_000).toISOString();
    expect(nextAction({ status: "sending", tx_signature: null, attempts: 1, sending_at: old }, {}, now)).toBe("send");
    expect(nextAction({ status: "sending", tx_signature: "sig", attempts: 1, sending_at: old }, { signature: "unknown" }, now)).toBe("send");
    expect(nextAction({ status: "sending", tx_signature: "sig", attempts: 5, sending_at: old }, { signature: "unknown" }, now)).toBe("give_up");
  });
  it("InvalidState con la cuenta ya cambiada se marca confirmado", () => {
    expect(nextAction({ status: "failed", tx_signature: null, attempts: 2 }, { alreadyApplied: true })).toBe("mark_confirmed");
  });
  it("deja de reintentar a los 5 intentos", () => {
    expect(nextAction({ status: "failed", tx_signature: null, attempts: 5 })).toBe("give_up");
    expect(nextAction({ status: "pending", tx_signature: null, attempts: 0 })).toBe("send");
    expect(nextAction({ status: "confirmed", tx_signature: "x", attempts: 1 })).toBe("skip");
  });
});

describe("money y geo", () => {
  it("convierte montos", () => {
    expect(toBase("10.5")).toBe(10_500_000n);
    expect(fromBase(10_500_000n)).toBe("10.5");
    expect(() => toBase("1.2345678")).toThrow();
  });
  it("valida polígonos y calcula hectáreas", () => {
    expect(() => validatePolygon(poly)).not.toThrow();
    expect(hectares(squareAround(-12, -77, 50))).toBeCloseTo(50, 0);
    expect(() => validatePolygon({ ...poly, coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] })).toThrow("Perú");
  });
});
