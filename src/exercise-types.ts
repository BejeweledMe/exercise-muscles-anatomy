export type Id =
  | "barbell_row" | "tbar_row" | "seated_cable_row" | "db_row_one_arm" | "pullover_cable" | "frontal_pulldown"
  | "rear_delt_fly" | "rear_delt_cable" | "smith_overhead_press" | "db_shoulder_press" | "upright_row"
  | "pec_deck" | "cable_crossover" | "decline_machine_press" | "db_bench_press"
  | "leg_curl_seated" | "leg_curl_lying" | "squat" | "leg_press" | "hack_squat" | "bulgarian_split_squat" | "smith_deadlift"
  | "curl" | "pulldown" | "kickback" | "extension" | "bench" | "lateral";
export type Role = "primary" | "assist" | "stabilizer" | "stretch";

export interface Work {
  role: Role;
  phases: [string, string];
}

export interface Variant {
  id: string;
  label: string;
  note: string;
  /** The default execution uses note. Other executions may override it by ID. */
  notesByExecution?: Record<string, string>;
  /** Muscle key in the resolved exercise's work map. */
  focus: string;
  workOverride?: Record<string, Work>;
  cues?: [string, string];
  setup?: string;
  mistake?: string;
}

export interface Execution {
  id: string;
  label: string;
  note?: string;
}

export interface Exercise {
  id: Id;
  title: string;
  short: string;
  note?: string;
  group: string;
  phases: [string, string];
  cues: [string, string];
  setup: string;
  mistake: string;
  work: Record<string, Work>;
  variants?: Variant[];
  variant?: Variant;
  effort?: 0 | 1;
  executions?: Execution[];
  execution?: Execution;
  links: { title: string; url: string }[];
}

export function work(role: Role, first: string, second: string): Work {
  return { role, phases: [first, second] };
}
