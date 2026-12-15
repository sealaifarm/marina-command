import type { State } from "./types";
import { buildDemo } from "./demo";

/** A marina with nothing in it yet. */
export function emptyState(): State {
  return {
    settings: {
      name: "My Marina",
      address: "",
      phone: "",
      email: "",
      checkInTime: "13:00",
      checkOutTime: "11:00",
      transientRate: 3.5,
      walkReminderDays: 7,
      areas: [],
    },
    docks: [], slips: [], customers: [], boats: [], reservations: [], tasks: [], reports: [], walks: [],
    leads: [], contacts: [], activity: [], floatPlans: [], documents: [], workOrders: [], launches: [],
    staff: [{ id: "st1", name: "Manager", role: "Manager", email: "", phone: "", active: true }],
    currentUserId: "st1",
    publicCode: "demo",
  };
}

/**
 * What a new browser starts with. For now: the Golden Tide Marina sample (src/data/demo.ts).
 * Before launch, delete demo.ts and return emptyState() here.
 */
export function buildSeed(): State {
  return buildDemo();
}
