import data from "@/data/demo-school.json";
import buso from "@/data/demo-buso.json";
import type { School } from "./types";

// Een verzonnen school (1ste graad, 4 klassen) om Roostr mee uit te proberen.
export const demoSchool = data as School;

// Een verzonnen BuSO-school (opleidingsvorm 3, 4 klassen): ateliers in blokken van vier lesuren, een opvoeder bij
// sociale vaardigheden, therapeuten zonder lessen (voor de begeleiding) en een klas die op donderdag op stage is.
export const demoBuso = buso as unknown as School;

export type DemoKind = "secundair" | "buso";
export const demoKinds: DemoKind[] = ["secundair", "buso"];
