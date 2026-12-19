/**
 * Application-level escrow rules for a deal.
 * This is the tested policy engine. It is NOT a deployed TON contract and it
 * cannot judge the quality of a digital file. On-chain settlement stays off
 * until a testnet contract is deployed and independently reviewed.
 */

export type DealStatus =
  | "CREATED"
  | "FUNDED"
  | "DELIVERED"
  | "COMPLETED"
  | "DISPUTED"
  | "REFUNDED"
  | "CANCELLED";

export type DealEvent =
  | { type: "fund"; txHash: string; amountNano: bigint }
  | { type: "deliver" }
  | { type: "complete" }
  | { type: "dispute" }
  | { type: "refund" }
  | { type: "cancel" };

export type Deal = {
  status: DealStatus;
  priceNano: bigint;
  feeNano: bigint;
  sellerNano: bigint;
  fundedNano: bigint;
  txHash: string | null;
  feeBooked: boolean;
  sellerBooked: boolean;
};

const NEXT: Record<DealStatus, DealStatus[]> = {
  CREATED: ["FUNDED", "CANCELLED"],
  FUNDED: ["DELIVERED", "DISPUTED", "REFUNDED"],
  DELIVERED: ["COMPLETED", "DISPUTED"],
  DISPUTED: ["REFUNDED", "COMPLETED"],
  COMPLETED: [],
  REFUNDED: [],
  CANCELLED: [],
};

export function createDeal(priceNano: bigint, feeNano: bigint, sellerNano: bigint): Deal {
  if (feeNano + sellerNano !== priceNano) throw new Error("split_mismatch");
  if (priceNano <= 0n || feeNano < 0n || sellerNano < 0n) throw new Error("bad_split");
  return {
    status: "CREATED",
    priceNano,
    feeNano,
    sellerNano,
    fundedNano: 0n,
    txHash: null,
    feeBooked: false,
    sellerBooked: false,
  };
}

export function applyDeal(deal: Deal, event: DealEvent): Deal {
  if (event.type === "fund") {
    if (deal.status !== "CREATED") throw new Error("replay_or_illegal");
    if (!event.txHash || event.txHash.length < 8) throw new Error("bad_tx");
    if (event.amountNano !== deal.priceNano) throw new Error("amount_mismatch");
    return { ...deal, status: "FUNDED", fundedNano: event.amountNano, txHash: event.txHash };
  }
  const to: DealStatus =
    event.type === "deliver"
      ? "DELIVERED"
      : event.type === "complete"
        ? "COMPLETED"
        : event.type === "dispute"
          ? "DISPUTED"
          : event.type === "refund"
            ? "REFUNDED"
            : "CANCELLED";
  if (!NEXT[deal.status].includes(to)) throw new Error(`illegal_${deal.status}_${to}`);
  if (to === "COMPLETED") {
    if (deal.feeBooked || deal.sellerBooked) throw new Error("replay_settlement");
    return { ...deal, status: to, feeBooked: true, sellerBooked: true };
  }
  if (to === "REFUNDED" || to === "CANCELLED") {
    if (deal.feeBooked || deal.sellerBooked) throw new Error("already_settled");
    return { ...deal, status: to, feeBooked: false, sellerBooked: false };
  }
  return { ...deal, status: to };
}
