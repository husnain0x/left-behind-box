import { hotelDate } from "@/lib/custody";

export type GuestOutcome = {
  decision: "approved" | "declined";
  location: string | null;
  instructions: string | null;
  deadline: Date | null;
  method: "pickup" | "shipment" | null;
  carrier: string | null;
  tracking: string | null;
  asOf: Date;
};

export function claimDate(value: Date) {
  return hotelDate(value);
}
