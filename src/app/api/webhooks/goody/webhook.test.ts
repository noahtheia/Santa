import { Webhook } from "svix";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = `whsec_${Buffer.from("a-test-signing-secret-32-bytes!!").toString("base64")}`;

const mocks = vi.hoisted(() => ({
  findSantaByOrderId: vi.fn(async (orderId: string) => (orderId === "order_1" ? { id: "s1" } : undefined)),
  applyOrderUpdate: vi.fn(async () => undefined),
}));
vi.mock("@/lib/store", () => ({ findSantaByOrderId: mocks.findSantaByOrderId }));
vi.mock("@/lib/order-updates", () => ({ applyOrderUpdate: mocks.applyOrderUpdate }));

const { POST } = await import("./route");

function signed(payload: unknown, secret = SECRET) {
  const body = JSON.stringify(payload);
  const id = "msg_1";
  const timestamp = new Date();
  const signature = new Webhook(secret).sign(id, timestamp, body);
  return new Request("http://localhost/api/webhooks/goody", {
    method: "POST",
    body,
    headers: {
      "svix-id": id,
      "svix-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
      "svix-signature": signature,
    },
  });
}

const shippedEvent = {
  event_type: "order.shipped",
  id: "evt_1",
  data: {
    id: "order_1",
    status: "shipped",
    shipments: [{ tracking_carrier: "UPS", delivery_eta: "2026-12-23" }],
  },
};

beforeEach(() => {
  vi.stubEnv("GOODY_WEBHOOK_SECRET", SECRET);
  mocks.applyOrderUpdate.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/webhooks/goody", () => {
  it("applies a signed shipping event to the right santa", async () => {
    const res = await POST(signed(shippedEvent));
    expect(res.status).toBe(200);
    expect(mocks.applyOrderUpdate).toHaveBeenCalledWith("s1", { state: "shipped", carrier: "UPS", eta: "2026-12-23" });
  });

  it("maps a refund event to a refund", async () => {
    await POST(signed({ ...shippedEvent, event_type: "order.refunded" }));
    expect(mocks.applyOrderUpdate).toHaveBeenCalledWith("s1", expect.objectContaining({ state: "refunded" }));
  });

  it("rejects a bad signature", async () => {
    const other = `whsec_${Buffer.from("some-other-secret-of-32-bytes!!!").toString("base64")}`;
    const res = await POST(signed(shippedEvent, other));
    expect(res.status).toBe(401);
    expect(mocks.applyOrderUpdate).not.toHaveBeenCalled();
  });

  it("rejects a tampered body", async () => {
    const req = signed(shippedEvent);
    const tampered = new Request(req.url, {
      method: "POST",
      headers: req.headers,
      body: JSON.stringify({ ...shippedEvent, event_type: "order.refunded" }),
    });
    expect((await POST(tampered)).status).toBe(401);
  });

  it("acknowledges events it doesn't act on", async () => {
    expect((await POST(signed({ ...shippedEvent, event_type: "order.gift_opened" }))).status).toBe(200);
    expect((await POST(signed({ ...shippedEvent, data: { ...shippedEvent.data, id: "someone_else" } }))).status).toBe(200);
    expect(mocks.applyOrderUpdate).not.toHaveBeenCalled();
  });

  it("is off until a signing secret is configured", async () => {
    vi.stubEnv("GOODY_WEBHOOK_SECRET", "");
    expect((await POST(signed(shippedEvent))).status).toBe(503);
  });
});
